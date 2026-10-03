import "server-only";
import type { Paper } from "@/generated/prisma/client";
import { validateCitations, type CitationReport, type CitationRow } from "@/lib/ai/citations";
import { embedQuery } from "@/lib/ai/embeddings";
import { AIConfigError } from "@/lib/ai/errors";
import { generate } from "@/lib/ai/generate";
import { resolveRoute, type GenerationTask } from "@/lib/ai/models";
import { buildPrompt, outputCacheKey, PROMPT_VERSION, type PromptInput } from "@/lib/ai/prompts";
import type { AcademicSummary, DetailedSummary } from "@/lib/ai/prompts/schemas";
import { NEXT_STEP_COPY, OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { buildContext, type BuiltContext, type ContextPaper } from "@/lib/rag/context";
import { toPaperMeta } from "@/lib/rag/paper";
import { buildRetrievalQuery, retrieveChunks } from "@/lib/rag/retrieve";
import type { DocumentSource } from "@/lib/rag/types";
import { GenerationInputError, kindOfTask, missingConfig, publicErrorMessage, taskFor } from "./config";
import {
  academicSummaryToMarkdown,
  buildReferences,
  detailedSummaryToMarkdown,
  mergeValidations,
  summariseReport,
  toDisplayContent,
} from "./render";
import { documentSources, ensureIngested, loadSelectedPapers, searchChunks, type UsageRecord } from "./store";
import {
  CITE_TOKEN_RE,
  MAX_PAPERS,
  MAX_QUESTION_LENGTH,
  MIN_PAPERS,
  parseCiteToken,
  type OutputKind,
  type StoredReference,
  type StoredValidation,
  type StreamEvent,
  type SummaryFormat,
} from "./types";

export type CreateInput = {
  userId: string;
  projectId: string;
  kind: OutputKind;
  format?: SummaryFormat;
  question?: string;
};

/**
 * Validates the request (ownership, number of picks, question, AI configuration) and creates a
 * pending Generation. Throws `GenerationInputError` / `AIConfigError` with user-safe messages.
 */
export async function createGeneration(input: CreateInput): Promise<string> {
  const task = taskFor(input.kind, input.format);
  const loaded = await loadSelectedPapers(input.userId, input.projectId);
  if (!loaded) throw new GenerationInputError(OUTPUT_COPY.errors.projectNotFound);

  const count = loaded.papers.length;
  const needed = MIN_PAPERS[input.kind];
  if (count < needed) {
    const label = input.kind === "qa" ? "Asking a question" : OUTPUT_COPY.titles[input.kind];
    throw new GenerationInputError(NEXT_STEP_COPY.tooFew(needed, count, label));
  }
  if (count > MAX_PAPERS) throw new GenerationInputError(NEXT_STEP_COPY.tooMany(MAX_PAPERS));

  const question = input.question?.trim() || null;
  if (input.kind === "qa") {
    if (!question) throw new GenerationInputError(NEXT_STEP_COPY.questionEmpty);
    if (question.length > MAX_QUESTION_LENGTH) throw new GenerationInputError(NEXT_STEP_COPY.questionTooLong(MAX_QUESTION_LENGTH));
  }

  const missing = missingConfig(task);
  if (missing) throw missing;

  const route = resolveRoute(task);
  const generation = await db.generation.create({
    data: {
      userId: input.userId,
      projectId: input.projectId,
      task,
      format: input.kind === "summary" ? (input.format ?? "basic") : null,
      question: input.kind === "qa" ? question : null,
      provider: route.provider,
      model: route.model,
      promptVersion: PROMPT_VERSION,
      status: "pending",
      inputPaperIds: loaded.papers.map((p) => p.id),
    },
    select: { id: true },
  });
  return generation.id;
}

type Emit = (event: StreamEvent) => void;

type Totals = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; latencyMs: number };

type Written = { text: string; report: CitationReport; regenerated: boolean; model: string };

const REGENERATE_NOTE =
  "\n\nNote: the previous draft could not be verified. Copy each cite label exactly as given in the sources, cite every sentence that reports a source, and do not write author names, years or DOIs.";

function toMarkdown(task: GenerationTask, data: unknown, text: string): string {
  if (task === "paper-summary-detailed") return detailedSummaryToMarkdown(data as DetailedSummary);
  if (task === "paper-summary-academic") return academicSummaryToMarkdown(data as AcademicSummary);
  return text.trim();
}

/** Generates, validates citations, and regenerates once when the report asks for it. */
async function writeValidated(
  task: GenerationTask,
  input: PromptInput & { context: BuiltContext },
  emit: Emit,
  usage: UsageRecord[],
  totals: Totals,
): Promise<Written> {
  const requireCitations = task !== "qa";
  for (let attempt = 0; ; attempt++) {
    if (attempt > 0) {
      emit({ type: "reset" });
      emit({ type: "stage", stage: "writing", detail: OUTPUT_COPY.regenerating });
    }
    const prompt = buildPrompt(task, input);
    const messages = prompt.messages.map((m, i) =>
      attempt > 0 && i === prompt.messages.length - 1 ? { ...m, content: m.content + REGENERATE_NOTE } : m,
    );
    const stream = generate({
      task,
      system: prompt.system,
      context: prompt.context,
      messages,
      schema: prompt.schema,
      stream: true,
    });
    for await (const delta of stream) {
      if (!prompt.schema) emit({ type: "delta", text: delta });
    }
    const result = await stream.result;
    usage.push({ task, provider: result.provider, model: result.model, ...result.usage });
    totals.inputTokens += result.usage.inputTokens;
    totals.outputTokens += result.usage.outputTokens;
    totals.cacheReadTokens += result.usage.cacheReadTokens;
    totals.cacheWriteTokens += result.usage.cacheWriteTokens;
    totals.latencyMs += result.latencyMs;

    const text = toMarkdown(task, result.data, result.text);
    if (prompt.schema) emit({ type: "delta", text });

    emit({ type: "stage", stage: "checking" });
    const report = validateCitations(text, input.context, { requireCitations });
    if (!report.shouldRegenerate || attempt >= 1) {
      return { text, report, regenerated: attempt > 0, model: result.model };
    }
  }
}

function embedTracked(usage: UsageRecord[]) {
  return async (text: string) => {
    const vector = await embedQuery(text);
    usage.push({
      task: "embed",
      provider: "openai",
      model: resolveRoute("embed").model,
      inputTokens: Math.ceil(text.length / 4),
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    return vector;
  };
}

type Section = {
  paperId: string;
  title: string;
  source: DocumentSource | "none";
  content: string;
  rawContent: string;
  validation: StoredValidation;
  cached: boolean;
};

type StoredReferences = { entries: StoredReference[]; sections?: Section[] };

/** Rows for GenerationCitation from cite tokens (used for reused summary sections). */
function rowsFromTokens(content: string): CitationRow[] {
  const rows: CitationRow[] = [];
  for (const match of content.matchAll(CITE_TOKEN_RE)) {
    const token = parseCiteToken(match[1]);
    for (const ref of token.refs) rows.push({ marker: "cached", paperId: ref.paperId, chunkId: null, page: ref.page, valid: true });
  }
  return rows;
}

function contextPapersFor(papers: Paper[], basisById: Map<string, ContextPaper["basis"]>): ContextPaper[] {
  return papers.map((paper, i) => ({
    number: i + 1,
    id: `P${i + 1}`,
    paper: toPaperMeta(paper),
    basis: basisById.get(paper.id) ?? "none",
    chunkCount: 0,
  }));
}

/** Previously validated summary section of this paper in the same format, model and prompt version. */
async function cachedSection(userId: string, task: GenerationTask, model: string, paperId: string, source: string) {
  const previous = await db.generation.findMany({
    where: {
      userId,
      task,
      model,
      promptVersion: PROMPT_VERSION,
      status: { in: ["complete", "flagged"] },
      inputPaperIds: { has: paperId },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { references: true },
  });
  for (const row of previous) {
    const refs = row.references as StoredReferences | null;
    const section = refs?.sections?.find((s) => s.paperId === paperId && s.validation.ok && s.source === source);
    if (section) return section;
  }
  return null;
}

/**
 * Runs a pending generation and streams progress. Always ends with a `done` or `error` event and
 * leaves the row in a final state; the work continues even if the client disconnects.
 */
export async function runGeneration(generationId: string, userId: string, emit: Emit): Promise<void> {
  const claimed = await db.generation.updateMany({
    where: { id: generationId, userId, status: "pending" },
    data: { status: "streaming" },
  });
  if (claimed.count !== 1) {
    emit({ type: "error", message: OUTPUT_COPY.errors.alreadyStarted });
    return;
  }
  const generation = await db.generation.findFirstOrThrow({ where: { id: generationId, userId } });
  const task = generation.task as GenerationTask;
  const kind = kindOfTask(task);
  const usage: UsageRecord[] = [];
  const totals: Totals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, latencyMs: 0 };
  const startedAt = Date.now();
  emit({ type: "generation", id: generationId });

  try {
    emit({ type: "stage", stage: "preparing" });
    const loaded = await loadSelectedPapers(userId, generation.projectId, generation.inputPaperIds);
    if (!loaded || loaded.papers.length < MIN_PAPERS[kind]) {
      throw new GenerationInputError(
        NEXT_STEP_COPY.tooFew(MIN_PAPERS[kind], loaded?.papers.length ?? 0, OUTPUT_COPY.titles[kind]),
      );
    }
    const { project, papers } = loaded;
    const missing = missingConfig(task);
    if (missing) throw missing;

    emit({ type: "stage", stage: "reading" });
    await ensureIngested(papers, {
      usage,
      onPaper: (done, total) => {
        if (total) emit({ type: "stage", stage: "reading", detail: OUTPUT_COPY.readingDetail(done, total) });
      },
    });

    const route = resolveRoute(task);
    const embed = embedTracked(usage);
    const rows: CitationRow[] = [];
    let content: string;
    let rawContent: string;
    let validation: StoredValidation;
    let regenerated = false;
    const references: StoredReferences = { entries: [] };
    let model = route.model;

    if (kind === "summary") {
      const sources = await documentSources(papers.map((p) => p.id));
      const sections: Section[] = [];
      const basisById = new Map<string, ContextPaper["basis"]>();
      for (const [i, paper] of papers.entries()) {
        emit({ type: "stage", stage: "writing", detail: OUTPUT_COPY.summarisingDetail(i + 1, papers.length) });
        emit({ type: "section", title: paper.title });
        const source = sources.get(paper.id) ?? "none";

        const cached = source === "none" ? null : await cachedSection(userId, task, route.model, paper.id, source);
        if (cached) {
          basisById.set(paper.id, cached.source);
          emit({ type: "delta", text: cached.content });
          rows.push(...rowsFromTokens(cached.content));
          sections.push({ ...cached, title: paper.title, cached: true });
          continue;
        }

        const retrieval = await retrieveChunks({
          query: buildRetrievalQuery(task, project.topic),
          paperIds: [paper.id],
          search: searchChunks,
          embedQuery: embed,
          topK: task === "paper-summary-basic" ? 8 : 16,
          perPaperCap: task === "paper-summary-basic" ? 8 : 16,
          minScore: 0,
        });
        const meta = toPaperMeta(paper);
        if (!retrieval.chunks.length) {
          basisById.set(paper.id, "none");
          const empty = OUTPUT_COPY.flags.noText(1);
          emit({ type: "delta", text: empty });
          sections.push({
            paperId: paper.id,
            title: paper.title,
            source: "none",
            content: empty,
            rawContent: "",
            validation: summariseReport(validateCitations("", buildContext({ papers: [meta], chunks: [], maxTokens: 1000 })), {
              regenerated: false,
              papersWithoutText: [paper.id],
              lowRelevance: false,
            }),
            cached: false,
          });
          continue;
        }
        const ctx = buildContext({ papers: [meta], chunks: retrieval.chunks, maxTokens: route.contextTokens });
        basisById.set(paper.id, ctx.papers[0].basis);
        const written = await writeValidated(task, { context: ctx, topic: project.topic }, emit, usage, totals);
        model = written.model;
        rows.push(...written.report.rows);
        sections.push({
          paperId: paper.id,
          title: paper.title,
          source: ctx.papers[0].basis,
          content: toDisplayContent(written.text, written.report),
          rawContent: written.text,
          validation: summariseReport(written.report, {
            regenerated: written.regenerated,
            papersWithoutText: [],
            lowRelevance: retrieval.lowRelevance,
          }),
          cached: false,
        });
      }
      if (sections.every((s) => s.source === "none")) throw new GenerationInputError(OUTPUT_COPY.errors.noText);
      content = sections.map((s) => `## ${s.title.replace(/\s+/g, " ").trim()}\n\n[[paper:${s.paperId}]]\n\n${s.content}`).join("\n\n");
      rawContent = sections.map((s) => s.rawContent).join("\n\n---\n\n");
      validation = mergeValidations(sections.map((s) => s.validation));
      regenerated = validation.regenerated;
      references.sections = sections;
      references.entries = buildReferences(
        contextPapersFor(papers, basisById),
        rows.filter((r) => r.valid && r.paperId).map((r) => r.paperId!),
      );
    } else {
      const retrieval = await retrieveChunks({
        query: buildRetrievalQuery(task, project.topic, generation.question ?? undefined),
        paperIds: papers.map((p) => p.id),
        search: searchChunks,
        embedQuery: embed,
        topK: kind === "qa" ? 16 : 30,
        perPaperCap: kind === "qa" ? 4 : 6,
      });
      if (!retrieval.chunks.length) throw new GenerationInputError(OUTPUT_COPY.errors.noText);
      const ctx = buildContext({ papers: papers.map(toPaperMeta), chunks: retrieval.chunks, maxTokens: route.contextTokens });

      emit({ type: "stage", stage: "writing" });
      const written = await writeValidated(
        task,
        { context: ctx, topic: project.topic, question: generation.question ?? undefined },
        emit,
        usage,
        totals,
      );
      model = written.model;
      regenerated = written.regenerated;
      content = toDisplayContent(written.text, written.report);
      rawContent = written.text;
      rows.push(...written.report.rows);
      validation = summariseReport(written.report, {
        regenerated,
        papersWithoutText: retrieval.papersWithoutChunks,
        lowRelevance: retrieval.lowRelevance,
      });
      references.entries = buildReferences(ctx.papers, written.report.citedPaperIds);
    }

    const allowed = new Set(papers.map((p) => p.id));
    const status = validation.ok ? "complete" : "flagged";
    await db.$transaction([
      db.generation.update({
        where: { id: generationId },
        data: {
          status,
          content,
          rawContent,
          references: references as object,
          validation: validation as object,
          regenerated,
          model,
          cacheKey: outputCacheKey({ task, model, paperIds: papers.map((p) => p.id) }),
          inputTokens: totals.inputTokens,
          outputTokens: totals.outputTokens,
          cacheReadTokens: totals.cacheReadTokens,
          cacheWriteTokens: totals.cacheWriteTokens,
          latencyMs: Date.now() - startedAt,
        },
      }),
      db.generationCitation.createMany({
        data: rows
          .filter((r) => r.paperId && allowed.has(r.paperId))
          .map((r) => ({ generationId, paperId: r.paperId!, chunkId: r.chunkId, page: r.page, marker: r.marker, valid: r.valid })),
      }),
      db.usageEvent.createMany({ data: usage.map((u) => usageRow(u, userId, generationId)) }),
    ]);
    emit({ type: "done", id: generationId, status });
  } catch (error) {
    const message = publicErrorMessage(error);
    if (!(error instanceof GenerationInputError) && !(error instanceof AIConfigError)) {
      console.error(JSON.stringify({ event: "generation.failed", generationId, task, error: errorName(error) }));
    }
    await db
      .$transaction([
        db.generation.update({
          where: { id: generationId },
          data: { status: "failed", error: message, latencyMs: Date.now() - startedAt },
        }),
        db.usageEvent.createMany({ data: usage.map((u) => usageRow(u, userId, generationId)) }),
      ])
      .catch(() => {});
    emit({ type: "error", message });
  }
}

function usageRow(u: UsageRecord, userId: string, generationId: string) {
  return {
    userId,
    generationId,
    task: u.task,
    provider: u.provider,
    model: u.model,
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    cacheReadTokens: u.cacheReadTokens,
  };
}

function errorName(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
  return error instanceof Error ? error.name : "UnknownError";
}
