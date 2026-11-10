import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { parseCitations, validateCitations, type CitationReport } from "@/lib/ai/citations";
import { generate } from "@/lib/ai/generate";
import { resolveRoute, TASK_ROUTES } from "@/lib/ai/models";
import { buildPrompt, PROMPT_VERSION } from "@/lib/ai/prompts";
import { estimateCostUsd, roundUsd } from "@/lib/billing/cost";
import { GateError } from "@/lib/billing/errors";
import { chargeAction, reserveAction } from "@/lib/billing/gate";
import type { ReasonCode, WalletSummary } from "@/lib/billing/types";
import { storedBrief } from "@/lib/brief/schema";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { db } from "@/lib/db";
import { GenerationInputError, missingConfig, publicErrorMessage } from "@/lib/generation/config";
import { summariseReport, toDisplayContent } from "@/lib/generation/render";
import type { UsageRecord } from "@/lib/generation/store";
import { retrievalBackend } from "@/lib/generation/store";
import {
  CHAPTER_KINDS,
  CITE_TOKEN_RE,
  FULL_DOCUMENT_TASK,
  MAX_REWRITE_INSTRUCTIONS_LENGTH,
  outputKindOf,
  parseCiteToken,
  type SourceOrder,
  type StoredReference,
} from "@/lib/generation/types";
import { buildContext } from "@/lib/rag/context";
import { toPaperMeta } from "@/lib/rag/paper";
import { retrieveChunks } from "@/lib/rag/retrieve";
import { parseCiteMeta } from "@/lib/uploads/cite-meta";
import { fileSourceKey, type ContextChunk, type DocumentSource, type FileMeta } from "@/lib/rag/types";
import { CORRECTION_SECTION_PREFIX } from "@/lib/corrections/types";
import { keepsVersions, snapshotOutput } from "@/lib/versions/history";
import { findChapter, IT_REPORT_MAX_UNCITED_RATIO, normaliseRewrittenChapter, replaceChapter, validationOptionsFor, type ChapterPart } from "./report";

const EDIT_TASK = "edit" as const;
const DEFAULT_INSTRUCTION = "Improve the clarity, flow and academic tone of this chapter without changing its facts.";
const RETRY_NOTE =
  "\n\nNote: the previous revision could not be verified. Copy every source label exactly as it appears in the chapter or the sources, and do not add author names, years, DOIs or new labels.";

export type RewriteInput = { userId: string; outputId: string; chapterId: string; instructions?: string };

export type RewriteResult =
  | { ok: true; wallet?: WalletSummary }
  | { ok: false; message: string; reason?: ReasonCode; wallet?: WalletSummary };

/** A rewrite row as the output page lists it under "Previous versions". */
export type ChapterVersion = { id: string; section: string; createdAt: Date; instructions: string | null; previous: string };

type StoredRefs = { entries?: StoredReference[]; sourceOrder?: SourceOrder } | null;

/** Whether a rewritten chapter may replace the original: every label it contains must resolve. */
export function rewriteVerified(report: CitationReport): boolean {
  const uncitedRatio = report.sentenceCount ? report.uncitedSentenceCount / report.sentenceCount : 0;
  return report.invalidRefs === 0 && report.freeformCitations.length === 0 && report.unknownDois.length === 0 && uncitedRatio <= IT_REPORT_MAX_UNCITED_RATIO;
}

/** Marks each reference as cited or not from the cite tokens in the assembled content. */
export function refreshCitedFlags(entries: StoredReference[], content: string): StoredReference[] {
  const cited = new Set<string>();
  for (const match of content.matchAll(CITE_TOKEN_RE)) {
    for (const ref of parseCiteToken(match[1]).refs) cited.add(ref.paperId);
  }
  return entries.map((e) => ({ ...e, cited: cited.has(e.paperId) }));
}

/**
 * Rewrites one chapter of a finished report with the `edit` task, using the brief, the whole report for
 * consistency, the chunks the chapter already cites and fresh retrieval from the same sources. The
 * parent output is updated in place (latest content); the rewrite row keeps the new chapter and the
 * version it replaced. Charged ("rewrite") only when the rewritten chapter passes the citation check.
 */
export async function rewriteChapter(input: RewriteInput): Promise<RewriteResult> {
  const instructions = input.instructions?.trim() ?? "";
  if (instructions.length > MAX_REWRITE_INSTRUCTIONS_LENGTH) {
    return { ok: false, message: IT_REPORT_COPY.chapters.instructionsTooLong(MAX_REWRITE_INSTRUCTIONS_LENGTH) };
  }
  const parent = await db.generation.findFirst({
    where: { id: input.outputId, userId: input.userId },
    include: { project: { select: { topic: true, briefJson: true, briefConfirmedAt: true } } },
  });
  const rewritable = parent && parent.task !== EDIT_TASK && (CHAPTER_KINDS.has(outputKindOf(parent.task)) || parent.task === FULL_DOCUMENT_TASK);
  if (!parent || !rewritable) {
    return { ok: false, message: IT_REPORT_COPY.errors.notFound };
  }
  if ((parent.status !== "complete" && parent.status !== "flagged") || !parent.content || !parent.rawContent) {
    return { ok: false, message: IT_REPORT_COPY.errors.notRewritable };
  }
  const rawChapter = findChapter(parent.rawContent, input.chapterId);
  if (!rawChapter || rawChapter.number == null || !findChapter(parent.content, input.chapterId)) {
    return { ok: false, message: IT_REPORT_COPY.errors.notFound };
  }
  // A full document's uploaded chapters are the student's own work and are never rewritten.
  if ((parent.references as { ownChapters?: string[] } | null)?.ownChapters?.includes(input.chapterId)) {
    return { ok: false, message: IT_REPORT_COPY.errors.notRewritable };
  }
  // A Free-plan preview is replaced when the document continues, so its chapters are not rewritten.
  if (parent.task === FULL_DOCUMENT_TASK) {
    const doc = await db.fullDocument.findFirst({ where: { outputId: parent.id }, select: { status: true } });
    if (doc?.status === "preview") return { ok: false, message: IT_REPORT_COPY.errors.notRewritable };
  }
  const missing = missingConfig(EDIT_TASK);
  if (missing) return { ok: false, message: publicErrorMessage(missing) };

  const route = resolveRoute(EDIT_TASK);
  let rewrite: { id: string; coinCost: number | null };
  try {
    rewrite = await reserveAction(input.userId, "rewrite", (tx, cost) =>
      tx.generation.create({
        data: {
          userId: input.userId,
          projectId: parent.projectId,
          task: EDIT_TASK,
          provider: route.provider,
          model: route.model,
          promptVersion: PROMPT_VERSION,
          status: "streaming",
          parentGenerationId: parent.id,
          section: input.chapterId,
          instructions: instructions || null,
          inputPaperIds: parent.inputPaperIds,
          coinAction: "rewrite",
          coinCost: cost,
        },
        select: { id: true, coinCost: true },
      }),
    );
  } catch (error) {
    if (error instanceof GateError) return { ok: false, message: error.message, reason: error.reason, wallet: error.wallet ?? undefined };
    return { ok: false, message: publicErrorMessage(error) };
  }

  const usage: UsageRecord[] = [];
  const startedAt = Date.now();
  try {
    const refs = parent.references as StoredRefs;
    const order: SourceOrder = refs?.sourceOrder ?? { paperIds: parent.inputPaperIds, fileIds: [] };
    const ctx = await rewriteContext(input.userId, order, refs?.entries ?? [], rawChapter, `${rawChapter.title} ${instructions}`, parent.project.topic, usage);
    const brief = storedBrief(parent.project);

    let text = "";
    let report: CitationReport | null = null;
    let model = route.model;
    for (let attempt = 0; attempt < 2; attempt++) {
      const prompt = buildPrompt(EDIT_TASK, {
        context: ctx,
        topic: parent.project.topic,
        brief,
        draft: rawChapter.text,
        instruction: instructions || DEFAULT_INSTRUCTION,
        report: parent.rawContent,
      });
      const messages = prompt.messages.map((m, i) =>
        attempt > 0 && i === prompt.messages.length - 1 ? { ...m, content: m.content + RETRY_NOTE } : m,
      );
      const result = await generate({ task: EDIT_TASK, system: prompt.system, systemData: prompt.systemData, context: prompt.context, messages });
      usage.push({ task: EDIT_TASK, provider: result.provider, model: result.model, ...result.usage });
      model = result.model;
      text = normaliseRewrittenChapter(rawChapter, result.text);
      report = validateCitations(text, ctx, validationOptionsFor("it-report"));
      if (rewriteVerified(report)) break;
    }
    if (!report || !rewriteVerified(report)) throw new GenerationInputError(IT_REPORT_COPY.errors.unverified);

    const display = toDisplayContent(text, report);
    const costUsd = roundUsd(usage.reduce((sum, u) => sum + usageCost(u), 0));
    const totals = usage.reduce(
      (t, u) => ({ input: t.input + u.inputTokens, output: t.output + u.outputTokens, read: t.read + u.cacheReadTokens, write: t.write + u.cacheWriteTokens }),
      { input: 0, output: 0, read: 0, write: 0 },
    );
    const allowed = new Set(order.paperIds);
    const keepVersion = (await keepsVersions(input.userId)) ? input.userId : null;
    await applyRewrite(parent.id, input.chapterId, text, display, keepVersion, async (tx, previous) => {
      await tx.generation.update({
        where: { id: rewrite.id },
        data: {
          status: "complete",
          content: display,
          rawContent: text,
          references: { previous } as object,
          validation: summariseReport(report!, { regenerated: false, papersWithoutText: [], lowRelevance: false }) as object,
          model,
          inputTokens: totals.input,
          outputTokens: totals.output,
          cacheReadTokens: totals.read,
          cacheWriteTokens: totals.write,
          costEstimateUsd: costUsd.toFixed(6),
          latencyMs: Date.now() - startedAt,
        },
      });
      await tx.generationCitation.createMany({
        data: report!.rows
          .filter((r) => r.paperId && allowed.has(r.paperId))
          .map((r) => ({ generationId: rewrite.id, paperId: r.paperId!, chunkId: r.chunkId, page: r.page, marker: r.marker, valid: r.valid })),
      });
      await tx.usageEvent.createMany({ data: usage.map((u) => usageRow(u, input.userId, rewrite.id)) });
    });

    let wallet: WalletSummary | undefined;
    try {
      wallet = await chargeAction(input.userId, "rewrite", {
        generationId: rewrite.id,
        apiCostUsd: costUsd,
        coins: rewrite.coinCost ?? undefined,
      });
    } catch (error) {
      console.error(JSON.stringify({ event: "billing.charge_failed", generationId: rewrite.id, error: error instanceof Error ? error.name : "UnknownError" }));
    }
    return { ok: true, wallet };
  } catch (error) {
    const message = publicErrorMessage(error);
    if (!(error instanceof GenerationInputError)) {
      console.error(JSON.stringify({ event: "rewrite.failed", generationId: rewrite.id, error: error instanceof Error ? error.name : "UnknownError" }));
    }
    await db
      .$transaction([
        db.generation.update({
          where: { id: rewrite.id },
          data: {
            status: "failed",
            error: message,
            latencyMs: Date.now() - startedAt,
            costEstimateUsd: roundUsd(usage.reduce((sum, u) => sum + usageCost(u), 0)).toFixed(6),
          },
        }),
        db.usageEvent.createMany({ data: usage.map((u) => usageRow(u, input.userId, rewrite.id)) }),
      ])
      .catch(() => {});
    return { ok: false, message };
  }
}

/**
 * Replaces the chapter in the parent's raw and display content with optimistic concurrency (two rewrites
 * of different chapters never overwrite each other), then runs `extra` in the same transaction with the
 * chapter version that was replaced. With `keepVersionFor` (a Pro user's id) the whole output as it was is
 * kept as a version first.
 */
async function applyRewrite(
  parentId: string,
  chapterId: string,
  raw: string,
  display: string,
  keepVersionFor: string | null,
  extra: (tx: Prisma.TransactionClient, previous: { content: string; rawContent: string }) => Promise<void>,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await db.generation.findUniqueOrThrow({
      where: { id: parentId },
      select: { content: true, rawContent: true, references: true, updatedAt: true },
    });
    const previousDisplay = findChapter(current.content ?? "", chapterId);
    const previousRaw = findChapter(current.rawContent ?? "", chapterId);
    const nextContent = replaceChapter(current.content ?? "", chapterId, display);
    const nextRaw = replaceChapter(current.rawContent ?? "", chapterId, raw);
    if (!previousDisplay || !previousRaw || nextContent == null || nextRaw == null) {
      throw new GenerationInputError(IT_REPORT_COPY.errors.notFound);
    }
    const refs = (current.references as StoredRefs) ?? {};
    const references = { ...refs, entries: refreshCitedFlags(refs.entries ?? [], nextContent) };
    const done = await db.$transaction(async (tx) => {
      const updated = await tx.generation.updateMany({
        where: { id: parentId, updatedAt: current.updatedAt },
        data: { content: nextContent, rawContent: nextRaw, references: references as object },
      });
      if (updated.count !== 1) return false;
      if (keepVersionFor) {
        await snapshotOutput(tx, {
          userId: keepVersionFor,
          generationId: parentId,
          content: current.content ?? "",
          rawContent: current.rawContent,
          references: current.references,
          reason: "rewrite",
          section: chapterId,
        });
      }
      await extra(tx, { content: previousDisplay.text, rawContent: previousRaw.text });
      return true;
    });
    if (done) return;
  }
  throw new GenerationInputError(IT_REPORT_COPY.errors.busy);
}

/**
 * Sources for a rewrite with the parent's numbering: the same papers and files in the same order, the
 * chunks the chapter already cites (kept first) and the best chunks for the chapter and instructions.
 */
export async function rewriteContext(
  userId: string,
  order: SourceOrder,
  entries: StoredReference[],
  chapter: ChapterPart,
  query: string,
  topic: string,
  usage: UsageRecord[],
  /** Reserve papers (already in `order`) searched first, so new evidence comes from them before the rest. */
  preferIds: string[] = [],
) {
  const paperRows = order.paperIds.length ? await db.paper.findMany({ where: { id: { in: order.paperIds } } }) : [];
  const byId = new Map(paperRows.map((p) => [p.id, p]));
  const papers = order.paperIds.flatMap((id) => (byId.get(id) ? [toPaperMeta(byId.get(id)!)] : []));
  const fileRows = order.fileIds.length
    ? await db.projectFile.findMany({ where: { id: { in: order.fileIds }, userId }, select: { id: true, originalName: true, kind: true, citeMeta: true } })
    : [];
  const fileById = new Map(fileRows.map((f) => [f.id, f]));
  // A deleted file keeps its slot so F-numbers do not shift; it has no chunks left to cite.
  const files: FileMeta[] = order.fileIds.map((id) => {
    const row = fileById.get(id);
    const title = entries.find((e) => e.paperId === `file:${id}`)?.title ?? "file";
    return { id, name: row?.originalName ?? title, kind: row?.kind ?? "deleted", cite: parseCiteMeta(row?.citeMeta) };
  });

  const cited = await citedChunks(chapter.text, papers.map((p) => p.id), files.map((f) => f.id));
  const sourceKeys = [...papers.map((p) => p.id), ...fileRows.map((f) => fileSourceKey(f.id))];
  const focus = [query.trim(), topic].filter(Boolean).join(" — ");
  const preferred = preferIds.filter((id) => byId.has(id));
  const reserve = preferred.length
    ? (await retrieveChunks({ query: { focus }, paperIds: preferred, backend: retrievalBackend(usage), topK: 6, perPaperCap: 2, minPerPaper: 0 })).chunks
    : [];
  const retrieved = sourceKeys.length
    ? (
        await retrieveChunks({
          query: { focus },
          paperIds: sourceKeys,
          backend: retrievalBackend(usage),
          topK: 12,
          perPaperCap: 4,
          minPerPaper: 0,
        })
      ).chunks
    : [];
  return buildContext({ papers, files, chunks: [...cited, ...reserve, ...retrieved], maxTokens: resolveRoute(EDIT_TASK).contextTokens });
}

/** The stored chunks behind the labels a chapter already carries, scored to be kept first. */
async function citedChunks(text: string, paperIds: string[], fileIds: string[]): Promise<ContextChunk[]> {
  const wanted = new Map<string, Set<number>>();
  for (const marker of parseCitations(text)) {
    for (const ref of marker.refs) {
      if (ref.chunkIndex == null) continue;
      const key = ref.prefix === "P" ? paperIds[ref.paperNumber - 1] : fileIds[ref.paperNumber - 1] && fileSourceKey(fileIds[ref.paperNumber - 1]);
      if (!key) continue;
      const set = wanted.get(key) ?? new Set<number>();
      set.add(ref.chunkIndex);
      wanted.set(key, set);
    }
  }
  if (!wanted.size) return [];
  const rows = await db.chunk.findMany({
    where: {
      OR: [...wanted].map(([key, indexes]) => ({
        index: { in: [...indexes] },
        document: key.startsWith("file:") ? { projectFileId: key.slice(5) } : { paperId: key },
      })),
    },
    select: {
      id: true,
      index: true,
      page: true,
      pageEnd: true,
      section: true,
      text: true,
      tokenCount: true,
      document: { select: { paperId: true, projectFileId: true, source: true } },
    },
  });
  return rows.map((r) => ({
    chunkId: r.id,
    paperId: r.document.paperId ?? fileSourceKey(r.document.projectFileId!),
    source: r.document.source as DocumentSource,
    index: r.index,
    page: r.page,
    pageEnd: r.pageEnd,
    section: r.section,
    text: r.text,
    tokenCount: r.tokenCount,
    score: 2,
  }));
}

/** Earlier versions of each chapter of an output, newest first. */
export async function chapterVersions(userId: string, outputId: string): Promise<ChapterVersion[]> {
  const rows = await db.generation.findMany({
    where: { userId, parentGenerationId: outputId, task: EDIT_TASK, status: "complete", NOT: { section: { startsWith: CORRECTION_SECTION_PREFIX } } },
    orderBy: { createdAt: "desc" },
    select: { id: true, section: true, createdAt: true, instructions: true, references: true },
  });
  return rows.flatMap((r) => {
    const previous = (r.references as { previous?: { content?: string } } | null)?.previous?.content;
    return r.section && previous ? [{ id: r.id, section: r.section, createdAt: r.createdAt, instructions: r.instructions, previous }] : [];
  });
}

export function usageCost(u: UsageRecord): number {
  const tier = TASK_ROUTES[u.task as keyof typeof TASK_ROUTES]?.tier;
  return tier ? estimateCostUsd(tier, u) : 0;
}

export function usageRow(u: UsageRecord, userId: string, generationId: string) {
  return {
    userId,
    generationId,
    task: u.task,
    provider: u.provider,
    model: u.model,
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    cacheReadTokens: u.cacheReadTokens,
    costUsd: usageCost(u).toFixed(6),
  };
}
