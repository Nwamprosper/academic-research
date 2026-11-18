import { parseCiteMeta, type CiteMeta } from "@/lib/uploads/cite-meta";
import { findRepeats, rewriteRepeats } from "@/lib/writing/repeats";
import { QUALITY_COPY } from "@/lib/copy/quality";
import { buildQualityReport, verifyEstimate } from "@/lib/quality/checks";
import { applyStrictMode, STRICT_TASKS } from "@/lib/quality/strict";
import { effectiveTier } from "@/lib/quality/tier";
import type { QualityReport } from "@/lib/quality/types";
import { recordSuccess } from "@/lib/feedback/rating";
import "server-only";
import type { Paper } from "@/generated/prisma/client";
import { validateCitations, type CitationReport, type CitationRow } from "@/lib/ai/citations";
import { generate } from "@/lib/ai/generate";
import type { ChatMessage } from "@/lib/ai/types";
import { resolveRoute, TASK_ROUTES, type GenerationTask, type TaskKind } from "@/lib/ai/models";
import { actionForOutput } from "@/lib/billing/actions";
import { getPlanConfig } from "@/lib/billing/config";
import { estimateCostUsd, roundUsd } from "@/lib/billing/cost";
import type { ActionId } from "@/lib/billing/defaults";
import { GateError } from "@/lib/billing/errors";
import { canPerform, chargeAction, reserveAction } from "@/lib/billing/gate";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { figuresForWriting, placeOrganogram, promptFigure } from "@/lib/figures/service";
import { expandSourceTables, sourceTablesForWriting } from "@/lib/figures/source-assets";
import { promptTable } from "@/lib/figures/prompt";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import { IT_REPORT_PREVIEW_CHAPTERS } from "@/lib/it-report/chapters";
import { validationOptionsFor } from "@/lib/it-report/report";
import { normaliseWritingStyle, rewriteVoice } from "@/lib/writing/voice";
import type { SlideStyle } from "@/lib/presentation/schema";
import { planAndResolve } from "@/lib/presentation/from-document";
import { loadSourceDoc, pickSourceFile } from "@/lib/presentation/load-source";
import { decodeDeckOptions, encodeDeckFormat, normaliseOptions, type DeckOptions } from "@/lib/presentation/plan";
import { dehydrateSlides, type StoredDeck } from "@/lib/presentation/stored-deck";
import { normaliseWorkType } from "@/lib/work-types";
import type { WalletSummary } from "@/lib/billing/types";
import {
  buildPrompt,
  INSTRUCTION_TASKS,
  MAX_INSTRUCTIONS_LENGTH,
  outputCacheKey,
  PROMPT_VERSION,
  type PromptInput,
} from "@/lib/ai/prompts";
import { storedBrief, type Brief } from "@/lib/brief/schema";
import type { AcademicSummary, DetailedSummary } from "@/lib/ai/prompts/schemas";
import { NEXT_STEP_COPY, OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { buildContext, type BuiltContext, type ContextFile, type ContextPaper } from "@/lib/rag/context";
import { toPaperMeta } from "@/lib/rag/paper";
import { buildRetrievalQuery, retrieveChunks } from "@/lib/rag/retrieve";
import { fileIdOfKey, fileSourceKey, type DocumentSource } from "@/lib/rag/types";
import { ensureFilesIndexed } from "@/lib/uploads/index-file";
import { readyProjectFiles } from "@/lib/uploads/service";
import { computedNumbers, uncitedText, unmatchedNumbers } from "@/lib/analysis/numbers";
import { analysisRunView } from "@/lib/analysis/service";
import { FIGURE_TOKEN_RE } from "@/lib/figures/markdown";
import { fileCacheKey, indexFileSections } from "./file-cache";
import { GenerationInputError, kindOfTask, missingConfig, publicErrorMessage, taskFor } from "./config";
import {
  academicSummaryToMarkdown,
  buildReferences,
  detailedSummaryToMarkdown,
  mergeValidations,
  summariseReport,
  toDisplayContent,
} from "./render";
import { requestAdvance } from "@/lib/full-document/schedule";
import { finishRun } from "./outcome";
import { markGenerationFailed, persistState, STEP_TIMEOUT_MESSAGE, StepTimeoutError, withStepLimit } from "./limits";
import { heartbeat, loadDoneSections, markSectionFailed, saveDoneSection, type SectionCitations } from "./sections";
import { documentSources, ensureIngested, loadSelectedPapers, retrievalBackend, type UsageRecord } from "./store";
import {
  ANALYSIS_KINDS,
  BRIEF_REQUIRED,
  CITE_TOKEN_RE,
  fileRefKey,
  hasEnoughSources,
  MAX_PAPERS,
  MAX_QUESTION_LENGTH,
  MIN_SOURCES,
  parseCiteToken,
  type OutputKind,
  type SourceOrder,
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
  /** Optional per-request instructions (literature review, background, IT report; the focus of a presentation). */
  instructions?: string;
  /** Earlier bullet decks only: Ink or Studio. Designed decks have one theme. */
  slideStyle?: SlideStyle;
  /** Presentations: the optional wizard answers (slide count, tone), kept in `Generation.format`. */
  deckOptions?: { slideCount?: number | null; tone?: string };
  /** Results analysis and discussion: the computed results to write from. */
  analysisRunId?: string;
  /** Q&A follow-up: the earlier answer this question follows. */
  followUpOf?: string;
};

/** Earlier turns sent with a follow-up question, and the length kept of each earlier answer. */
const FOLLOW_UP_TURNS = 3;
const FOLLOW_UP_ANSWER_CHARS = 4000;

/**
 * The earlier questions and answers of a follow-up, oldest first. Citation tokens are removed so the earlier
 * answer is context only: the new answer must cite the sources block again.
 */
async function followUpHistory(userId: string, parentId: string | null): Promise<ChatMessage[]> {
  const turns: ChatMessage[][] = [];
  let id = parentId;
  while (id && turns.length < FOLLOW_UP_TURNS) {
    const row = await db.generation.findFirst({
      where: { id, userId, task: "qa" },
      select: { question: true, content: true, status: true, parentGenerationId: true },
    });
    if (!row) break;
    if (row.question && row.content && (row.status === "complete" || row.status === "flagged")) {
      const answer = row.content.replace(CITE_TOKEN_RE, "").replace(/\[\[[a-z]+:[^\]]*\]\]/g, "").replace(/[ \t]+([.,;:])/g, "$1").trim();
      turns.unshift([
        { role: "user", content: row.question },
        { role: "assistant", content: answer.slice(0, FOLLOW_UP_ANSWER_CHARS) },
      ]);
    }
    id = row.parentGenerationId;
  }
  return turns.flat();
}

/**
 * Validates the request (ownership, number of picks, question, AI configuration), checks the plan
 * and coins, and creates a pending Generation that holds the coins until it completes. Throws
 * `GenerationInputError` / `AIConfigError` / `GateError` with user-safe messages.
 */
export async function createGeneration(input: CreateInput): Promise<string> {
  const task = taskFor(input.kind, input.format);
  const loaded = await loadSelectedPapers(input.userId, input.projectId);
  if (!loaded) throw new GenerationInputError(OUTPUT_COPY.errors.projectNotFound);

  const presentation = input.kind === "presentation";
  const count = loaded.papers.length;
  const fileCount = (await readyProjectFiles(input.userId, input.projectId)).length;
  if (presentation) {
    if (!fileCount) throw new GenerationInputError(PRESENTATION_COPY.needFile);
  } else if (input.kind === "discussion" && !hasEnoughSources("discussion", count, fileCount)) {
    throw new GenerationInputError(OUTPUT_COPY.errors.noDiscussionPapers);
  } else if (!hasEnoughSources(input.kind, count, fileCount)) {
    const label = input.kind === "qa" ? "Asking a question" : OUTPUT_COPY.titles[input.kind];
    throw new GenerationInputError(NEXT_STEP_COPY.tooFew(MIN_SOURCES[input.kind], count + fileCount, label));
  }
  if (!presentation && count > MAX_PAPERS) throw new GenerationInputError(NEXT_STEP_COPY.tooMany(MAX_PAPERS));

  const question = input.question?.trim() || null;
  if (input.kind === "qa") {
    if (!question) throw new GenerationInputError(NEXT_STEP_COPY.questionEmpty);
    if (question.length > MAX_QUESTION_LENGTH) throw new GenerationInputError(NEXT_STEP_COPY.questionTooLong(MAX_QUESTION_LENGTH));
  }
  let parentGenerationId: string | null = null;
  if (input.kind === "qa" && input.followUpOf) {
    const parent = await db.generation.findFirst({
      where: { id: input.followUpOf, userId: input.userId, projectId: input.projectId, task: "qa", status: { in: ["complete", "flagged"] } },
      select: { id: true },
    });
    if (!parent) throw new GenerationInputError(OUTPUT_COPY.errors.notFound);
    parentGenerationId = parent.id;
  }
  const instructions = INSTRUCTION_TASKS.has(task) ? input.instructions?.trim() || null : null;
  if (instructions && instructions.length > MAX_INSTRUCTIONS_LENGTH) {
    throw new GenerationInputError(NEXT_STEP_COPY.instructionsTooLong(MAX_INSTRUCTIONS_LENGTH));
  }

  const missing = missingConfig(task);
  if (missing) throw missing;

  let analysisRunId: string | null = null;
  if (ANALYSIS_KINDS.has(input.kind)) {
    const run = input.analysisRunId
      ? await db.analysisRun.findFirst({ where: { id: input.analysisRunId, userId: input.userId, projectId: input.projectId }, select: { id: true } })
      : null;
    if (!run) throw new GenerationInputError(OUTPUT_COPY.errors.noResults);
    analysisRunId = run.id;
  }

  const route = resolveRoute(task);
  const user = await db.user.findUniqueOrThrow({ where: { id: input.userId }, select: { plan: true } });
  const action = actionForOutput(input.kind, input.format, await getPlanConfig(user.plan));
  if (BRIEF_REQUIRED.has(input.kind) && !storedBrief(loaded.project)) {
    // A plan lock is the more useful answer, so it comes before the missing brief.
    const check = await canPerform(input.userId, action);
    if (!check.ok) throw new GateError(check.reason, check.message, check.wallet);
    throw new GenerationInputError(IT_REPORT_COPY.needBrief);
  }
  const generation = await reserveAction(input.userId, action, (tx, cost) =>
    tx.generation.create({
      data: {
        userId: input.userId,
        projectId: input.projectId,
        task,
        format: input.kind === "summary" ? (input.format ?? "basic") : presentation ? encodeDeckFormat(normaliseOptions(input.deckOptions)) : null,
        question: input.kind === "qa" ? question : null,
        instructions,
        provider: route.provider,
        model: route.model,
        promptVersion: PROMPT_VERSION,
        status: "pending",
        // Retracted ids stay frozen so the run can warn that they were dropped.
        inputPaperIds: presentation ? [] : [...loaded.papers, ...loaded.retracted].map((p) => p.id),
        coinAction: action,
        coinCost: cost,
        analysisRunId,
        parentGenerationId,
      },
      select: { id: true },
    }),
  );
  return generation.id;
}

/** The computed results as the writer sees them: chart placements removed. */
function stripFigureTokens(markdown: string): string {
  return markdown.replace(FIGURE_TOKEN_RE, "").replace(/\n{3,}/g, "\n\n");
}

/** Estimated API cost of one usage record, from the planning price table. */
function usageCostUsd(u: UsageRecord): number {
  const tier = TASK_ROUTES[u.task as TaskKind]?.tier;
  return tier ? estimateCostUsd(tier, u) : 0;
}

type Emit = (event: StreamEvent) => void;

type Totals = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; latencyMs: number; truncated: boolean };

type Written = { text: string; report: CitationReport; regenerated: boolean; model: string; quality?: QualityReport };

/** Milliseconds per stage of one run, logged as `generation.timing` (summaries add up across papers). */
type StageTimings = {
  prepareMs: number;
  ingestMs: number;
  retrieveMs: number;
  firstTokenMs: number | null;
  generateMs: number;
  validateMs: number;
  saveMs: number;
  attempts: number;
};

/** The default 2 s wait to start a transaction is too short when the database is waking up. */
const SAVE_TX = { timeout: 60_000, maxWait: 15_000 };

const REGENERATE_NOTE =
  "\n\nNote: the previous answer could not be verified. Copy each cite label exactly as given in the sources, cite every sentence that reports a source, and do not write author names, years or DOIs.";

const STRICT_NOTE =
  "\n\nStrict sourcing: write only claims that a supplied source supports, and cite every such sentence with its exact label. If the sources do not support a point, leave it out rather than stating it from memory. Never state a number, quotation or finding that is not in the cited passage.";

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
  timings: StageTimings,
  /** Priority tier: drop claims no source backs, then run the extra verification pass. */
  strict = false,
): Promise<Written> {
  const validateOptions = validationOptionsFor(task);
  for (let attempt = 0; ; attempt++) {
    timings.attempts++;
    const generateStart = performance.now();
    if (attempt > 0) {
      emit({ type: "reset" });
      emit({ type: "stage", stage: "writing", detail: OUTPUT_COPY.regenerating });
    }
    const prompt = buildPrompt(task, input);
    const messages = prompt.messages.map((m, i) =>
      i === prompt.messages.length - 1 ? { ...m, content: m.content + (strict ? STRICT_NOTE : "") + (attempt > 0 ? REGENERATE_NOTE : "") } : m,
    );
    const stream = generate({
      task,
      system: prompt.system,
      systemData: prompt.systemData,
      context: prompt.context,
      messages,
      schema: prompt.schema,
      stream: true,
    });
    for await (const delta of stream) {
      timings.firstTokenMs ??= Math.round(performance.now() - generateStart);
      if (!prompt.schema) emit({ type: "delta", text: delta });
    }
    const result = await stream.result;
    timings.generateMs += Math.round(performance.now() - generateStart);
    usage.push({ task, provider: result.provider, model: result.model, ...result.usage });
    totals.inputTokens += result.usage.inputTokens;
    totals.outputTokens += result.usage.outputTokens;
    totals.cacheReadTokens += result.usage.cacheReadTokens;
    totals.cacheWriteTokens += result.usage.cacheWriteTokens;
    totals.latencyMs += result.latencyMs;
    // Only the kept attempt counts: a later, complete attempt clears a cut-off one.
    totals.truncated = result.truncated;

    let text = toMarkdown(task, result.data, result.text);
    if (prompt.schema) emit({ type: "delta", text });

    emit({ type: "stage", stage: "checking" });
    const validateStart = performance.now();
    let report = validateCitations(text, input.context, validateOptions);
    timings.validateMs += Math.round(performance.now() - validateStart);
    if (!report.shouldRegenerate || attempt >= 1) {
      // Repetition: one targeted rewrite of only the flagged paragraphs (no extra call when nothing repeats).
      if (!prompt.schema) {
        const repeats = findRepeats(text);
        if (repeats.length) {
          const rewritten = await rewriteRepeats(text, repeats, async (request) => {
            const again = await generate({ task, system: prompt.system, systemData: prompt.systemData, context: prompt.context, messages: [{ role: "user", content: request }] });
            usage.push({ task, provider: again.provider, model: again.model, ...again.usage });
            totals.inputTokens += again.usage.inputTokens;
            totals.outputTokens += again.usage.outputTokens;
            return again.text;
          });
          const fixedReport = validateCitations(rewritten, input.context, validateOptions);
          if (rewritten !== text && findRepeats(rewritten).length < repeats.length && fixedReport.invalidRefs <= report.invalidRefs) {
            emit({ type: "reset" });
            emit({ type: "delta", text: rewritten });
            text = rewritten;
            report = fixedReport;
          }
        }
      }
      // Voice: sentences that speak of the author in the third person get one targeted rewrite (no extra call otherwise).
      if (!prompt.schema && task === "it-report" && input.brief) {
        const style = normaliseWritingStyle(input.brief.writing_style);
        const fixed = await rewriteVoice(text, style, async (request) => {
          const again = await generate({ task, system: prompt.system, systemData: prompt.systemData, context: prompt.context, messages: [{ role: "user", content: request }] });
          usage.push({ task, provider: again.provider, model: again.model, ...again.usage });
          totals.inputTokens += again.usage.inputTokens;
          totals.outputTokens += again.usage.outputTokens;
          return again.text;
        });
        if (fixed !== text) {
          emit({ type: "reset" });
          emit({ type: "delta", text: fixed });
          text = fixed;
          report = validateCitations(text, input.context, validateOptions);
        }
      }
      if (!strict) return { text, report, regenerated: attempt > 0, model: result.model };
      emit({ type: "stage", stage: "checking", detail: QUALITY_COPY.progress(verifyEstimate(report.sentenceCount, input.context.papers.length)) });
      const strictResult = applyStrictMode(text, input.context);
      const finalReport = validateCitations(strictResult.text, input.context, validateOptions);
      const quality = buildQualityReport({ text: strictResult.text, ctx: input.context, report: finalReport, removed: strictResult.removed, removedCount: strictResult.removedCount });
      return { text: strictResult.text, report: finalReport, regenerated: attempt > 0, model: result.model, quality };
    }
  }
}

type Section = {
  paperId: string;
  title: string;
  source: DocumentSource | "none";
  content: string;
  rawContent: string;
  validation: StoredValidation;
  cached: boolean;
  /** Work type the section was written for; sections stored before work types are "general". */
  workType?: string;
  /** Uploaded files only: the file row's `updatedAt` when summarised (a changed file is summarised again). */
  fileVersion?: string;
};

function emptyValidation(context: BuiltContext, papersWithoutText: string[]): StoredValidation {
  return summariseReport(validateCitations("", context), { regenerated: false, papersWithoutText, lowRelevance: false });
}

/** A deck has no citation markers: it is built only from the uploaded documents listed on its Source slide. */
function deckValidation(): StoredValidation {
  return {
    ok: true,
    regenerated: false,
    totalRefs: 0,
    validRefs: 0,
    repairedRefs: 0,
    invalidRefs: 0,
    uncitedSentenceCount: 0,
    sentenceCount: 0,
    uncitedSentences: [],
    freeformCitations: [],
    unknownDois: [],
    papersWithoutText: [],
    lowRelevance: false,
  };
}

/**
 * Writes a designed presentation from the uploaded document: reads the file's own structure and pictures, asks
 * for a slide plan, checks it against the document and stores the slides (pictures stay in the file and are read
 * again when the deck is downloaded). The slide count and tone come from `format`, the focus from `instructions`.
 */
async function writeDesignedDeck(input: {
  userId: string;
  projectId: string;
  project: { title: string | null; briefJson: unknown; briefConfirmedAt: Date | null };
  files: { id: string; name: string; kind: string; cite: CiteMeta | null }[];
  format: string | null;
  instructions: string | null;
  emit: Emit;
  usage: UsageRecord[];
  totals: Totals;
  timings: StageTimings;
}): Promise<{ stored: StoredDeck; used: ContextFile[]; rawContent: string; model: string }> {
  const { emit, usage, totals, timings } = input;
  const source = pickSourceFile(input.files);
  if (!source) throw new GenerationInputError(PRESENTATION_COPY.needFile);
  const readStart = performance.now();
  const { doc } = await loadSourceDoc(input.userId, input.projectId, source.id);
  timings.retrieveMs += Math.round(performance.now() - readStart);

  emit({ type: "stage", stage: "writing" });
  const options: DeckOptions = decodeDeckOptions(input.format, input.instructions);
  // Presenter and institution appear on the cover only when the student confirmed them in Project details.
  const brief = storedBrief(input.project);
  const start = performance.now();
  const resolved = await planAndResolve(doc, options, { title: input.project.title, byline: [brief?.student_name ?? "", brief?.institution ?? ""] });
  timings.firstTokenMs ??= Math.round(performance.now() - start);
  timings.generateMs += Math.round(performance.now() - start);
  for (const result of resolved.results) {
    timings.attempts++;
    usage.push({ task: "presentation", provider: result.provider, model: result.model, ...result.usage });
    totals.inputTokens += result.usage.inputTokens;
    totals.outputTokens += result.usage.outputTokens;
    totals.cacheReadTokens += result.usage.cacheReadTokens;
    totals.cacheWriteTokens += result.usage.cacheWriteTokens;
    totals.latencyMs += result.latencyMs;
  }
  const others = input.files.filter((f) => f.id !== source.id).length;
  if (others) resolved.note.assumptions.push(`${others} other file${others === 1 ? "" : "s"} in this project ${others === 1 ? "was" : "were"} not used: the presentation is built from ${source.name}.`);
  const stored: StoredDeck = { version: 2, designed: true, title: resolved.title, fileId: source.id, slides: dehydrateSlides(resolved.slides), note: resolved.note };
  const used = buildContext({ papers: [], files: [source], chunks: [], maxTokens: 1_000 }).files;
  const last = resolved.results[resolved.results.length - 1];
  return { stored, used, rawContent: last.text, model: last.model };
}

type StoredReferences = { entries: StoredReference[]; sections?: Section[]; sourceOrder?: SourceOrder };

/** Retrieval query for an IT report: what the student did and where. */
function itReportQuery(brief: Brief | null): string | undefined {
  if (!brief) return undefined;
  return [brief.training_organization, brief.unit, brief.tasks_or_activities].filter(Boolean).join(" ").slice(0, 600) || undefined;
}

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
async function cachedSection(userId: string, task: GenerationTask, model: string, paperId: string, source: string, workType: string) {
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
    const section = refs?.sections?.find(
      (s) => s.paperId === paperId && s.validation.ok && s.source === source && (s.workType ?? "general") === workType,
    );
    if (section) return section;
  }
  return null;
}

/** Previously validated summary sections of this project's uploaded files, keyed by `fileRefKey`, newest first. */
async function cachedFileSections(userId: string, task: GenerationTask, model: string, projectId: string, workType: string) {
  const previous = await db.generation.findMany({
    where: { userId, projectId, task, model, promptVersion: PROMPT_VERSION, status: { in: ["complete", "flagged"] } },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { references: true },
  });
  return indexFileSections(
    previous.map((row) => (row.references as StoredReferences | null)?.sections),
    workType,
  );
}

/** One step runs at most this long before it hands the rest to a new invocation (the route limit is 300 s). */
const STEP_BUDGET_MS = 150_000;

/** Ends a step early without failing the job: the user cancelled, or the step's time is used up. */
class StopRun extends Error {
  constructor(readonly reason: "cancelled" | "yielded") {
    super(reason);
  }
}

/** Starts (or continues) a job on the server in its own invocation; the client only watches. */
export function scheduleGeneration(generationId: string, userId: string) {
  return requestAdvance(generationId, () => runGeneration(generationId, userId, () => undefined), "generations");
}

/**
 * Runs a pending generation in steps. Each finished section is saved at once; a step ends after about
 * `STEP_BUDGET_MS` and the next one picks up at the first section that is not done. Progress is read from the
 * database by whoever watches (the route's status stream); `emit` is only a convenience for tests and logs.
 * A failed, paused or cancelled job keeps its finished sections and can be resumed.
 */
export async function runGeneration(generationId: string, userId: string, emit: Emit): Promise<void> {
  try {
    await withStepLimit(runGenerationStep(generationId, userId, emit));
  } catch (error) {
    if (!(error instanceof StepTimeoutError)) {
      // The step handles its own failures; anything that still escapes must not leave the job looking busy.
      console.error(JSON.stringify({ event: "generation.step_escaped", generationId, error: errorName(error), message: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500) }));
      await markGenerationFailed(generationId, OUTPUT_COPY.errors.failed);
      emit({ type: "error", message: OUTPUT_COPY.errors.failed });
      return;
    }
    console.error(JSON.stringify({ event: "generation.step_timeout", generationId }));
    await markGenerationFailed(generationId, STEP_TIMEOUT_MESSAGE);
    emit({ type: "error", message: STEP_TIMEOUT_MESSAGE });
  }
}

async function runGenerationStep(generationId: string, userId: string, emit: Emit): Promise<void> {
  const claimed = await db.generation.updateMany({
    where: { id: generationId, userId, status: "pending" },
    data: { status: "streaming", lastHeartbeat: new Date(), attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) {
    emit({ type: "error", message: OUTPUT_COPY.errors.alreadyStarted });
    return;
  }
  const generation = await db.generation.findFirstOrThrow({ where: { id: generationId, userId } }).catch(async (error) => {
    // Claimed but unreadable: end it visibly rather than leaving it "streaming".
    console.error(JSON.stringify({ event: "generation.load_failed", generationId, error: errorName(error) }));
    await markGenerationFailed(generationId, OUTPUT_COPY.errors.failed);
    return null;
  });
  if (!generation) {
    emit({ type: "error", message: OUTPUT_COPY.errors.failed });
    return;
  }
  const task = generation.task as GenerationTask;
  const kind = kindOfTask(task);
  const usage: UsageRecord[] = [];
  const totals: Totals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, latencyMs: 0, truncated: false };
  const startedAt = Date.now();
  const timings: StageTimings = { prepareMs: 0, ingestMs: 0, retrieveMs: 0, firstTokenMs: null, generateMs: 0, validateMs: 0, saveMs: 0, attempts: 0 };
  const timed = async <T,>(stage: "ingestMs" | "retrieveMs", work: Promise<T>): Promise<T> => {
    const start = performance.now();
    try {
      return await work;
    } finally {
      timings[stage] += Math.round(performance.now() - start);
    }
  };
  const logTimings = (outcome: string) =>
    console.info(JSON.stringify({ event: "generation.timing", generationId, task, outcome, ...timings, totalMs: Date.now() - startedAt }));
  emit({ type: "generation", id: generationId });
  const sliceCostUsd = () => roundUsd(usage.reduce((sum, u) => sum + usageCostUsd(u), 0));
  /** Cost of the earlier steps of this job (their usage events are already saved) plus this step's. */
  const totalCostUsd = async () => {
    const prior = await db.usageEvent.aggregate({ where: { generationId }, _sum: { costUsd: true } });
    return roundUsd(Number(prior._sum.costUsd ?? 0) + sliceCostUsd());
  };
  const isCancelled = async () => (await db.generation.findUnique({ where: { id: generationId }, select: { status: true } }))?.status === "cancelled";
  /** Section being written, so a failure can be recorded against it. */
  let current: { index: number; sourceKey: string; title: string } | null = null;

  try {
    emit({ type: "stage", stage: "preparing" });
    const [loaded, fileRows] = await Promise.all([
      loadSelectedPapers(userId, generation.projectId, generation.inputPaperIds),
      readyProjectFiles(userId, generation.projectId),
    ]);
    if (!loaded) throw new GenerationInputError(OUTPUT_COPY.errors.projectNotFound);
    if (kind === "presentation" && !fileRows.length) throw new GenerationInputError(PRESENTATION_COPY.needFile);
    if (!hasEnoughSources(kind, loaded.papers.length, fileRows.length)) {
      throw new GenerationInputError(
        NEXT_STEP_COPY.tooFew(MIN_SOURCES[kind], loaded.papers.length + fileRows.length, OUTPUT_COPY.titles[kind]),
      );
    }
    const { project } = loaded;
    let papers = loaded.papers;
    const workType = normaliseWorkType(project.projectType) || "general";
    const strictTier = effectiveTier(project) === "priority";
    const missing = missingConfig(task);
    if (missing) throw missing;
    timings.prepareMs = Date.now() - startedAt;

    emit({ type: "stage", stage: "reading" });
    // An IT report is written from the student's answers and photographs alone: no papers are picked, no files
    // are read as sources and nothing is retrieved or cited.
    if (kind === "it-report") papers = [];
    const files = (kind === "it-report" ? [] : fileRows).map((f) => ({ id: f.id, name: f.originalName, kind: f.kind, cite: parseCiteMeta(f.citeMeta) }));
    const filesReady = ensureFilesIndexed(
      files.map((f) => f.id),
      usage,
    ).then(() => files);
    filesReady.catch(() => {});
    await timed(
      "ingestMs",
      Promise.all([
        ensureIngested(papers, {
          usage,
          onPaper: (done, total) => {
            if (total) emit({ type: "stage", stage: "reading", detail: OUTPUT_COPY.readingDetail(done, total) });
          },
        }),
        filesReady,
      ]),
    );

    const route = resolveRoute(task);
    const backend = retrievalBackend(usage);
    const rows: CitationRow[] = [];
    let content: string;
    let rawContent: string;
    let validation: StoredValidation;
    let regenerated = false;
    const references: StoredReferences = { entries: [] };
    let model = route.model;
    /** False when every summary section was reused from cache: reuse costs no coins. */
    let freshWork = true;

    if (kind === "summary") {
      const sources = await documentSources(papers.map((p) => p.id));
      const sections: Section[] = [];
      const basisById = new Map<string, ContextPaper["basis"]>();
      const fileContexts: ContextFile[] = [];
      const citedFileIds = new Set<string>();
      const total = papers.length + files.length;
      // Sections finished by an earlier step are kept as they are and never written again.
      const done = await loadDoneSections(generationId);
      /** Saves a finished section, marks the job alive, and ends the step when cancelled or out of time. */
      const keep = async (index: number, section: Section, sectionRows: CitationRow[], cited: string[] = []) => {
        const citations: SectionCitations = {
          rows: sectionRows,
          source: section.source,
          cached: section.cached,
          workType: section.workType,
          fileVersion: section.fileVersion,
          citedFileIds: cited,
        };
        await saveDoneSection(generationId, { index, sourceKey: section.paperId, title: section.title, content: section.content, rawContent: section.rawContent, citations, validation: section.validation });
        await heartbeat(generationId);
        current = null;
        if (await isCancelled()) throw new StopRun("cancelled");
        if (index < total - 1 && Date.now() - startedAt > STEP_BUDGET_MS) throw new StopRun("yielded");
      };
      /** A section from an earlier step, put back as it was. */
      const restore = (index: number, paperId?: string) => {
        const d = done.get(index)!;
        const c = d.citations;
        rows.push(...c.rows);
        for (const id of c.citedFileIds) citedFileIds.add(id);
        if (paperId) basisById.set(paperId, c.source as ContextPaper["basis"]);
        sections.push({
          paperId: d.sourceKey,
          title: d.title,
          source: c.source as Section["source"],
          content: d.content,
          rawContent: d.rawContent,
          validation: d.validation as StoredValidation,
          cached: c.cached,
          workType: c.workType,
          fileVersion: c.fileVersion,
        });
      };
      /** A truncated section is flagged, so the job is not charged. */
      const checked = (v: StoredValidation): StoredValidation => {
        if (!totals.truncated) return v;
        totals.truncated = false;
        return { ...v, ok: false, warnings: [...(v.warnings ?? []), OUTPUT_COPY.truncated] };
      };
      const summaryChunks = task === "paper-summary-basic" ? 8 : 16;
      // Every paper's cache lookup and retrieval start now, so later sections do not wait on them.
      const prepared = papers.map((paper, i) => {
        const source = sources.get(paper.id) ?? "none";
        const work = (async () => {
          // Sections finished by an earlier step need no lookup or retrieval.
          if (done.has(i)) return { source, cached: null, retrieval: null };
          const cached = source === "none" ? null : await cachedSection(userId, task, route.model, paper.id, source, workType);
          if (cached) return { source, cached, retrieval: null };
          const retrieval = await retrieveChunks({
            query: buildRetrievalQuery(task, project.topic),
            paperIds: [paper.id],
            backend,
            topK: summaryChunks,
            perPaperCap: summaryChunks,
            fillPerPaper: summaryChunks,
            minScore: 0,
          });
          return { source, cached: null, retrieval };
        })();
        work.catch(() => {});
        return work;
      });
      for (const [i, paper] of papers.entries()) {
        if (done.has(i)) {
          restore(i, paper.id);
          continue;
        }
        current = { index: i, sourceKey: paper.id, title: paper.title };
        emit({ type: "stage", stage: "writing", detail: OUTPUT_COPY.summarisingDetail(i + 1, total) });
        emit({ type: "section", title: paper.title });
        const { cached, retrieval } = await timed("retrieveMs", prepared[i]);
        if (cached) {
          basisById.set(paper.id, cached.source);
          emit({ type: "delta", text: cached.content });
          const cachedRows = rowsFromTokens(cached.content);
          rows.push(...cachedRows);
          const section: Section = { ...cached, title: paper.title, cached: true };
          sections.push(section);
          await keep(i, section, cachedRows);
          continue;
        }

        const meta = toPaperMeta(paper);
        if (!retrieval?.chunks.length) {
          basisById.set(paper.id, "none");
          const empty = OUTPUT_COPY.flags.noText(1);
          emit({ type: "delta", text: empty });
          const section: Section = {
            paperId: paper.id,
            title: paper.title,
            source: "none",
            content: empty,
            rawContent: "",
            validation: emptyValidation(buildContext({ papers: [meta], chunks: [], maxTokens: 1000 }), [paper.id]),
            cached: false,
            workType,
          };
          sections.push(section);
          await keep(i, section, []);
          continue;
        }
        const ctx = buildContext({ papers: [meta], chunks: retrieval.chunks, maxTokens: route.contextTokens });
        basisById.set(paper.id, ctx.papers[0].basis);
        const written = await writeValidated(task, { context: ctx, topic: project.topic, workType }, emit, usage, totals, timings);
        model = written.model;
        rows.push(...written.report.rows);
        const section: Section = {
          paperId: paper.id,
          title: paper.title,
          source: ctx.papers[0].basis,
          content: toDisplayContent(written.text, written.report),
          rawContent: written.text,
          validation: checked(
            summariseReport(written.report, {
              regenerated: written.regenerated,
              papersWithoutText: [],
              lowRelevance: retrieval.lowRelevance,
            }),
          ),
          cached: false,
          workType,
        };
        sections.push(section);
        await keep(i, section, written.report.rows);
      }
      // Each ready uploaded file gets its own section, reused while the file row is unchanged.
      const fileVersions = new Map(fileRows.map((f) => [f.id, f.updatedAt.toISOString()]));
      const fileCache = files.length ? await cachedFileSections(userId, task, route.model, project.id, workType) : new Map<string, Section>();
      for (const [i, file] of files.entries()) {
        const index = papers.length + i;
        fileContexts.push({ number: i + 1, id: `F${i + 1}`, file, chunkCount: 0 });
        if (done.has(index)) {
          restore(index);
          continue;
        }
        current = { index, sourceKey: fileRefKey(file.id), title: file.name };
        emit({ type: "stage", stage: "writing", detail: OUTPUT_COPY.summarisingDetail(index + 1, total) });
        emit({ type: "section", title: file.name });
        const fileVersion = fileVersions.get(file.id);
        const reused = fileCache.get(fileCacheKey(fileRefKey(file.id), fileVersion));
        if (reused) {
          emit({ type: "delta", text: reused.content });
          const reusedCited = reused.content.includes(`${fileRefKey(file.id)}@`);
          if (reusedCited) citedFileIds.add(file.id);
          const section: Section = { ...reused, title: file.name, cached: true };
          sections.push(section);
          await keep(index, section, [], reusedCited ? [file.id] : []);
          continue;
        }
        const retrieval = await timed(
          "retrieveMs",
          retrieveChunks({
            query: buildRetrievalQuery(task, project.topic),
            paperIds: [fileSourceKey(file.id)],
            backend,
            topK: summaryChunks,
            perPaperCap: summaryChunks,
            fillPerPaper: summaryChunks,
            minScore: 0,
          }),
        );
        if (!retrieval.chunks.length) {
          const empty = OUTPUT_COPY.flags.noText(1);
          emit({ type: "delta", text: empty });
          const section: Section = {
            paperId: fileRefKey(file.id),
            title: file.name,
            source: "none",
            content: empty,
            rawContent: "",
            validation: emptyValidation(buildContext({ papers: [], files: [file], chunks: [], maxTokens: 1000 }), []),
            cached: false,
            workType,
          };
          sections.push(section);
          await keep(index, section, []);
          continue;
        }
        const ctx = buildContext({ papers: [], files: [file], chunks: retrieval.chunks, maxTokens: route.contextTokens });
        const written = await writeValidated(task, { context: ctx, topic: project.topic, workType }, emit, usage, totals, timings);
        model = written.model;
        rows.push(...written.report.rows);
        for (const id of written.report.citedFileIds) citedFileIds.add(id);
        const section: Section = {
          paperId: fileRefKey(file.id),
          title: file.name,
          source: "upload",
          content: toDisplayContent(written.text, written.report),
          rawContent: written.text,
          validation: checked(
            summariseReport(written.report, {
              regenerated: written.regenerated,
              papersWithoutText: [],
              lowRelevance: retrieval.lowRelevance,
            }),
          ),
          cached: false,
          workType,
          fileVersion,
        };
        sections.push(section);
        await keep(index, section, written.report.rows, [...written.report.citedFileIds]);
      }
      if (sections.every((s) => s.source === "none")) throw new GenerationInputError(OUTPUT_COPY.errors.noText);
      freshWork = sections.some((s) => !s.cached && s.source !== "none");
      content = sections.map((s) => `## ${s.title.replace(/\s+/g, " ").trim()}\n\n[[paper:${s.paperId}]]\n\n${s.content}`).join("\n\n");
      rawContent = sections.map((s) => s.rawContent).join("\n\n---\n\n");
      validation = mergeValidations(sections.map((s) => s.validation));
      const sectionWarnings = [...new Set(sections.flatMap((s) => s.validation.warnings ?? []))];
      if (sectionWarnings.length) validation = { ...validation, warnings: sectionWarnings };
      regenerated = validation.regenerated;
      references.sections = sections;
      references.entries = buildReferences(
        contextPapersFor(papers, basisById),
        rows.filter((r) => r.valid && r.paperId).map((r) => r.paperId!),
        fileContexts,
        citedFileIds,
      );
    } else if (kind === "presentation") {
      const deck = await writeDesignedDeck({
        userId,
        projectId: generation.projectId,
        project,
        files,
        format: generation.format,
        instructions: generation.instructions,
        emit,
        usage,
        totals,
        timings,
      });
      model = deck.model;
      content = JSON.stringify(deck.stored);
      rawContent = deck.rawContent;
      validation = deckValidation();
      references.entries = buildReferences([], [], deck.used, deck.used.map((f) => f.file.id));
    } else if (ANALYSIS_KINDS.has(kind)) {
      const run = generation.analysisRunId ? await analysisRunView(userId, generation.analysisRunId) : null;
      if (!run) throw new GenerationInputError(OUTPUT_COPY.errors.noResults);
      const stored = storedBrief(project);
      const discussion = kind === "discussion";
      // Selected papers are optional context for the interpretation and the substance of a discussion; the
      // data file itself is never a source.
      const retrieval = papers.length
        ? await timed("retrieveMs", retrieveChunks({
            query: buildRetrievalQuery(task, project.topic, undefined, stored?.title_or_topic || project.title || undefined),
            paperIds: papers.map((p) => p.id),
            backend,
            topK: discussion ? 30 : 24,
            perPaperCap: 6,
          }))
        : { chunks: [], papersWithoutChunks: [], lowRelevance: false };
      if (discussion && !retrieval.chunks.length) throw new GenerationInputError(OUTPUT_COPY.errors.noText);
      const ctx = buildContext({ papers: papers.map(toPaperMeta), files: [], chunks: retrieval.chunks, maxTokens: route.contextTokens });
      references.sourceOrder = { paperIds: papers.map((p) => p.id), fileIds: [] };
      const tables = stripFigureTokens(run.markdown);
      const computed = computedNumbers({ output: run.output, topic: project.topic, brief: stored });

      emit({ type: "stage", stage: "writing" });
      const write = (note = "") =>
        writeValidated(task, { context: ctx, topic: project.topic, presentResults: tables + note, brief: stored ? { ...stored, project_type: workType } : null, workType }, emit, usage, totals, timings);
      // A discussion quotes studies' own figures in cited sentences; only its uncited sentences speak for the data.
      const unmatchedIn = (text: string) => unmatchedNumbers(discussion ? uncitedText(text) : text, computed);
      let written = await write();
      let unmatched = unmatchedIn(written.text);
      if (unmatched.length) {
        emit({ type: "reset" });
        emit({ type: "stage", stage: "writing", detail: OUTPUT_COPY.regenerating });
        written = await write(`\n\nNote: the previous version quoted figures that are not in these results (${unmatched.slice(0, 10).join(", ")}). Quote only figures exactly as they appear above.`);
        unmatched = unmatchedIn(written.text);
        regenerated = true;
      }
      model = written.model;
      regenerated ||= written.regenerated;
      rows.push(...written.report.rows);
      const summary = summariseReport(written.report, {
        regenerated,
        papersWithoutText: retrieval.papersWithoutChunks,
        lowRelevance: discussion ? retrieval.lowRelevance : false,
      });
      validation = { ...summary, ok: summary.ok && unmatched.length === 0, unmatchedNumbers: unmatched };
      const text = toDisplayContent(written.text, written.report);
      content = discussion ? text : `## ${OUTPUT_COPY.resultsHeading}\n\n${run.markdown}\n\n${text}`;
      rawContent = written.text;
      references.entries = buildReferences(ctx.papers, written.report.citedPaperIds, [], []);
    } else {
      const stored = storedBrief(project);
      const brief = stored ? { ...stored, project_type: workType } : null;
      const itReport = kind === "it-report";
      if (BRIEF_REQUIRED.has(kind) && !brief) throw new GenerationInputError(IT_REPORT_COPY.needBrief);
      const sourceKeys = [...papers.map((p) => p.id), ...files.map((f) => fileSourceKey(f.id))];
      const history = kind === "qa" && generation.parentGenerationId ? await followUpHistory(userId, generation.parentGenerationId) : [];
      // A follow-up such as "and in rural areas?" is searched together with the question it follows.
      const earlierQuestion = history.findLast((m) => m.role === "user")?.content;
      const question = [earlierQuestion, generation.question].filter(Boolean).join(" ") || undefined;
      // An IT report may have no papers or files at all: it is then written from the brief alone.
      const retrieval =
        itReport
          ? { chunks: [], papersWithoutChunks: [], lowRelevance: false }
          : await timed("retrieveMs", retrieveChunks({
              query: buildRetrievalQuery(
                task,
                project.topic,
                itReport ? itReportQuery(brief) : question,
                brief?.title_or_topic || project.title || undefined,
              ),
              paperIds: sourceKeys,
              backend,
              topK: kind === "qa" ? 16 : 30,
              perPaperCap: kind === "qa" ? 4 : itReport ? 10 : 6,
            }));
      if (!retrieval.chunks.length && !itReport) throw new GenerationInputError(OUTPUT_COPY.errors.noText);
      const ctx = buildContext({ papers: papers.map(toPaperMeta), files, chunks: retrieval.chunks, maxTokens: route.contextTokens });
      references.sourceOrder = { paperIds: papers.map((p) => p.id), fileIds: files.map((f) => f.id) };

      emit({ type: "stage", stage: "writing" });
      const written = await writeValidated(
        task,
        {
          context: ctx,
          topic: project.topic,
          question: generation.question ?? undefined,
          ...(history.length ? { history } : {}),
          short: generation.coinAction === "lit-review-short",
          ...(itReport && generation.coinAction === "it-report-preview" ? { chapters: IT_REPORT_PREVIEW_CHAPTERS } : {}),
          brief,
          instructions: generation.instructions,
          workType,
          ...(itReport ? { figures: [...(await figuresForWriting(userId, generation.projectId)).map(promptFigure), ...(await sourceTablesForWriting(userId, generation.projectId)).map(promptTable)] } : {}),
        },
        emit,
        usage,
        totals,
        timings,
        strictTier && STRICT_TASKS.has(task),
      );
      model = written.model;
      regenerated = written.regenerated;
      content = toDisplayContent(written.text, written.report);
      if (itReport) {
        content = await expandSourceTables(content, userId, generation.projectId);
        content = await placeOrganogram(content, userId, generation.projectId);
      }
      rawContent = written.text;
      rows.push(...written.report.rows);
      validation = summariseReport(written.report, {
        regenerated,
        papersWithoutText: retrieval.papersWithoutChunks.filter((id) => !fileIdOfKey(id)),
        // Papers are optional background for an IT report, so weak relevance is not a warning there.
        lowRelevance: itReport ? false : retrieval.lowRelevance,
      });
      if (written.quality) validation = { ...validation, quality: written.quality };
      references.entries = buildReferences(ctx.papers, written.report.citedPaperIds, ctx.files, written.report.citedFileIds);
    }

    if (await isCancelled()) throw new StopRun("cancelled");
    const saveStart = performance.now();
    const allowed = new Set(papers.map((p) => p.id));
    const finished = finishRun(validation, { truncated: totals.truncated, retractedDropped: loaded.retracted.length });
    validation = finished.validation;
    const status = finished.status;
    const costEstimateUsd = await totalCostUsd();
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
          inputTokens: { increment: totals.inputTokens },
          outputTokens: { increment: totals.outputTokens },
          cacheReadTokens: { increment: totals.cacheReadTokens },
          cacheWriteTokens: { increment: totals.cacheWriteTokens },
          costEstimateUsd: costEstimateUsd.toFixed(6),
          latencyMs: (generation.latencyMs ?? 0) + (Date.now() - startedAt),
          lastHeartbeat: new Date(),
        },
      }),
      db.generationCitation.createMany({
        data: rows
          .filter((r) => r.paperId && allowed.has(r.paperId))
          .map((r) => ({ generationId, paperId: r.paperId!, chunkId: r.chunkId, page: r.page, marker: r.marker, valid: r.valid })),
      }),
      db.usageEvent.createMany({ data: usage.map((u) => usageRow(u, userId, generationId)) }),
    ], SAVE_TX);
    // A flagged output (cut off, or its citations did not verify) is not charged; only "complete" work is.
    const wallet = finished.charge ? await chargeCompleted(generation, userId, { freshWork, costEstimateUsd }) : undefined;
    if (status === "complete") await recordSuccess(userId);
    timings.saveMs = Math.round(performance.now() - saveStart);
    logTimings(status);
    emit({ type: "done", id: generationId, status, wallet });
  } catch (error) {
    if (error instanceof StopRun) {
      // Finished sections are already saved; keep this step's usage and, when out of time, queue the next step.
      logTimings(error.reason);
      const cost = await totalCostUsd().catch(() => sliceCostUsd());
      await db
        .$transaction([
          db.generation.update({
            where: { id: generationId },
            data: {
              ...(error.reason === "yielded" ? { status: "pending" } : {}),
              lastHeartbeat: new Date(),
              inputTokens: { increment: totals.inputTokens },
              outputTokens: { increment: totals.outputTokens },
              cacheReadTokens: { increment: totals.cacheReadTokens },
              cacheWriteTokens: { increment: totals.cacheWriteTokens },
              costEstimateUsd: cost.toFixed(6),
              latencyMs: (generation.latencyMs ?? 0) + (Date.now() - startedAt),
            },
          }),
          db.usageEvent.createMany({ data: usage.map((u) => usageRow(u, userId, generationId)) }),
        ], SAVE_TX)
        .catch(() => {});
      if (error.reason === "yielded") await scheduleGeneration(generationId, userId);
      return;
    }
    logTimings("failed");
    if (current) await markSectionFailed(generationId, current.index, current.sourceKey, current.title).catch(() => {});
    const message = publicErrorMessage(error);
    // Every failure is logged with its real cause (known or not); the student sees only the safe message.
    console.error(JSON.stringify({ event: "generation.failed", generationId, task, error: errorName(error), message: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500) }));
    const failureCost = (await totalCostUsd().catch(() => sliceCostUsd())).toFixed(6);
    const saved = await persistState("failed_state", () =>
      db.$transaction([
        db.generation.update({
          where: { id: generationId },
          data: { status: "failed", error: message, latencyMs: Date.now() - startedAt, costEstimateUsd: failureCost },
        }),
        db.usageEvent.createMany({ data: usage.map((u) => usageRow(u, userId, generationId)) }),
      ], SAVE_TX),
    );
    // The usage rows may be what failed: the failed state itself must still land.
    if (!saved) await markGenerationFailed(generationId, message, { latencyMs: Date.now() - startedAt, costEstimateUsd: failureCost });
    emit({ type: "error", message });
  }
}

/**
 * Charges the coins held by a completed output (complete or flagged). Outputs created before coins
 * existed carry no action and are not charged. A billing failure is logged and never loses the draft.
 */
async function chargeCompleted(
  generation: { id: string; coinAction: string | null; coinCost: number | null },
  userId: string,
  result: { freshWork: boolean; costEstimateUsd: number },
): Promise<WalletSummary | undefined> {
  if (!generation.coinAction) return undefined;
  try {
    return await chargeAction(userId, generation.coinAction as ActionId, {
      generationId: generation.id,
      apiCostUsd: result.costEstimateUsd,
      coins: result.freshWork ? (generation.coinCost ?? undefined) : 0,
      note: result.freshWork ? undefined : "cached",
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "billing.charge_failed", generationId: generation.id, error: errorName(error) }));
    return undefined;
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
    costUsd: usageCostUsd(u).toFixed(6),
  };
}

function errorName(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
  return error instanceof Error ? error.name : "UnknownError";
}
