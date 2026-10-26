import { documentQuality } from "@/lib/quality/document";
import { effectiveTier } from "@/lib/quality/tier";
import "server-only";
import type { FullDocument, DocumentSegment } from "@/generated/prisma/client";
import { AIConfigError } from "@/lib/ai/errors";
import { resolveRoute } from "@/lib/ai/models";
import { PROMPT_VERSION } from "@/lib/ai/prompts";
import { roundUsd } from "@/lib/billing/cost";
import { GateError } from "@/lib/billing/errors";
import {
  canStartFullDocument,
  chargeSegment,
  defaultPreviewPricer,
  fullDocumentActionFor,
  reholdFullDocument,
  releaseFullDocument,
  reserveFullDocument,
  type FullDocumentAction,
  type FullDocumentReason,
} from "@/lib/billing/full-document";
import { storedBrief, type Brief } from "@/lib/brief/schema";
import { OUTPUT_COPY } from "@/lib/copy";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { db } from "@/lib/db";
import { citationStyleOf } from "@/lib/export/references";
import { GenerationInputError, missingConfig, publicErrorMessage } from "@/lib/generation/config";
import type { UsageRecord } from "@/lib/generation/store";
import { loadSelectedPapers } from "@/lib/generation/store";
import { FULL_DOCUMENT_TASK, type StoredReference } from "@/lib/generation/types";
import { resolveProjectLayout } from "@/lib/templates/project-layout";
import type { ResolvedTemplate } from "@/lib/templates/schema";
import { schoolOf } from "@/lib/templates/schools";
import { isHigherDegree } from "@/lib/work-types";
import { applyCodeFixes, runChecks } from "@/lib/format/check";
import { relabelReferences } from "@/lib/citations/relabel";
import { DEFAULT_SPEC, UNIZIK_SPEC } from "@/lib/citations/render";
import { generationNotes, countWords } from "@/lib/citations/notes";
import { docTypeProfile } from "@/lib/schools/profile";
import { joinSegments, mergeReferences, sortReferences } from "./assemble";
import { readMemory, seedMemory, type ProjectMemory } from "./memory";
import { chapterCount, chapterTask, findPlanned, nextStep, planSegments, planShares, previewKeys, previewPrice, type PlannedSegment } from "./plan";
import { requestAdvance } from "./schedule";
import {
  FINISHED_STATUSES,
  HANDOFF_IDLE_MS,
  isChapteredWorkType,
  isSettled,
  MAX_HANDOFFS,
  MAX_SEGMENT_ATTEMPTS,
  MAX_SEGMENT_REWRITES,
  readSetup,
  SETUP_STALE_MS,
  sourceMinimum,
  STAGE_TIMEOUT_MS,
  STUCK_MS,
  type DocumentSetup,
  type SetupInput,
} from "./types";
import {
  extractMemory,
  fitUpload,
  runConsistency,
  usageCostUsd,
  writeAbstract,
  writeChapter,
  writePrelims,
  type DoneSegment,
  type SegmentOutput,
  type WriteContext,
} from "./writers";

/**
 * Runs full documents one segment at a time. `startFullDocument` freezes the template and the sources,
 * creates the segments and holds the price; each `advanceOnce` call claims the next runnable segment,
 * writes it, saves it, charges its share and says whether another segment can run now. The caller
 * (the advance route, or `runChain` in scripts and as a fallback) schedules the next call, so every
 * segment runs in its own invocation.
 */

const E = FULL_DOCUMENT_COPY.errors;
const SAVE_TX = { timeout: 60_000, maxWait: 15_000 };
const FINISHED = [...FINISHED_STATUSES];

type DocRow = FullDocument & {
  segments: DocumentSegment[];
  project: { id: string; topic: string; title: string | null; projectType: string | null; schoolFormat: string | null; qualityTier: string | null; briefJson: unknown; briefConfirmedAt: Date | null };
};

/** What a segment row keeps besides its checks: rewrite count, revision request and finished batches. */
type SegmentMeta = {
  rewrites: number;
  revision?: string;
  batches?: { raw: string; display: string; references: StoredReference[] }[];
};

export function segmentMeta(checks: unknown): SegmentMeta {
  const raw = (checks && typeof checks === "object" ? checks : {}) as Record<string, unknown>;
  return {
    rewrites: typeof raw.rewrites === "number" ? raw.rewrites : 0,
    ...(typeof raw.revision === "string" && raw.revision ? { revision: raw.revision } : {}),
    ...(Array.isArray(raw.batches) ? { batches: raw.batches as SegmentMeta["batches"] } : {}),
  };
}

function withMeta(checks: object | null | undefined, meta: SegmentMeta): object {
  const out: Record<string, unknown> = { ...(checks ?? {}), rewrites: meta.rewrites };
  if (meta.revision) out.revision = meta.revision;
  if (meta.batches?.length) out.batches = meta.batches;
  return out;
}

function referencesOf(value: unknown): StoredReference[] {
  const entries = (value as { entries?: unknown } | null)?.entries;
  return Array.isArray(entries) ? (entries as StoredReference[]) : [];
}

async function loadDocument(documentId: string): Promise<DocRow | null> {
  return db.fullDocument.findUnique({
    where: { id: documentId },
    include: {
      segments: { orderBy: { order: "asc" } },
      project: { select: { id: true, topic: true, title: true, projectType: true, schoolFormat: true, qualityTier: true, briefJson: true, briefConfirmedAt: true } },
    },
  });
}

export function planOf(doc: Pick<FullDocument, "templateSnapshot" | "workType" | "setup">): PlannedSegment[] {
  const setup = readSetup(doc.setup);
  return planSegments(doc.templateSnapshot as ResolvedTemplate, { workType: doc.workType, studyType: setup.studyType, lengthScale: setup.lengthScale });
}

function promptBrief(brief: Brief | null, setup: DocumentSetup, workType: string): Brief | null {
  if (!brief) return null;
  return { ...brief, project_type: workType as Brief["project_type"], supervisor: setup.supervisor || brief.supervisor };
}

const priorityDocument = (doc: DocRow) => effectiveTier(doc.project) === "priority";

function contextFor(doc: DocRow, plan: PlannedSegment[], usage: UsageRecord[]): WriteContext {
  const setup = readSetup(doc.setup);
  const action = doc.coinAction as FullDocumentAction;
  return {
    documentId: doc.id,
    userId: doc.userId,
    projectId: doc.projectId,
    workType: doc.workType,
    school: schoolOf(doc.workType, doc.project.schoolFormat),
    topic: doc.project.title || doc.project.topic,
    template: doc.templateSnapshot as ResolvedTemplate,
    setup,
    plan,
    brief: promptBrief(storedBrief(doc.project), setup, doc.workType),
    chaptered: isChapteredWorkType(doc.workType),
    documentLabel: FULL_DOCUMENT_COPY.documentTypes[action] ?? FULL_DOCUMENT_COPY.documentTypes["full-document"],
    usage,
    strict: effectiveTier(doc.project) === "priority",
  };
}

/** Chapter uploads of a document whose text is ready. */
async function readyUploadIds(doc: DocRow): Promise<Set<string>> {
  const ids = doc.segments.flatMap((s) => s.uploadFileIds);
  if (!ids.length) return new Set();
  const rows = await db.projectFile.findMany({ where: { id: { in: ids }, userId: doc.userId, status: "ready" }, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}

function log(event: string, data: Record<string, unknown>) {
  console.info(JSON.stringify({ event: `full_document.${event}`, ...data }));
}

/** What a failure logs: its class and message (cut short), never a prompt or a key. */
function describeError(error: unknown) {
  return { error: error instanceof Error ? error.name : "UnknownError", message: (error instanceof Error ? error.message : String(error)).slice(0, 500) };
}

/** A stage that ran past `STAGE_TIMEOUT_MS`. */
export class StageTimeoutError extends Error {
  constructor() {
    super("The stage timed out");
    this.name = "StageTimeoutError";
  }
}

/** Runs `work` against a deadline: the model calls get an abort signal, and a stage that ignores it is still cut off. */
async function withDeadline<T>(work: (signal: AbortSignal) => Promise<T>, ms = STAGE_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new StageTimeoutError());
    }, ms);
  });
  try {
    return await Promise.race([work(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Writes a state change that must not be lost: retried, and logged when it still fails. */
async function persist(label: string, write: () => Promise<unknown>, attempts = 3): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    try {
      await write();
      return true;
    } catch (error) {
      if (i === attempts - 1) console.error(JSON.stringify({ event: `full_document.${label}_not_saved`, ...describeError(error) }));
    }
  }
  return false;
}

/* ---------------------------------------------------------------- start */

export type StartResult =
  | { ok: true; documentId: string }
  | { ok: false; message: string; reason?: FullDocumentReason | "BRIEF" | "SOURCES" | "RUNNING"; documentId?: string; needs?: NeededInput[] };

/** Needs Input before a document can start: what is missing, so the screen can list it. */
export type NeededInput = { field: "brief" | "sources"; label: string; have?: number; need?: number };

/** Picked papers (in pick order) and ready material files: the sources every segment numbers the same way. */
async function sourceOrderFor(userId: string, projectId: string) {
  const [loaded, files] = await Promise.all([
    loadSelectedPapers(userId, projectId),
    db.projectFile.findMany({ where: { userId, projectId, status: "ready", role: "material" }, orderBy: { createdAt: "asc" }, select: { id: true } }),
  ]);
  return { paperIds: loaded?.papers.map((p) => p.id) ?? [], fileIds: files.map((f) => f.id) };
}

/** A document in progress for the project, if any. */
export async function activeDocument(userId: string, projectId: string) {
  return db.fullDocument.findFirst({
    where: { userId, projectId, status: { notIn: FINISHED } },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true },
  });
}

/**
 * Starts a full document: checks the brief, the sources and the coins, freezes the resolved template and
 * the source order, creates the document with its planned segments, holds the price and schedules the
 * first segment. `lengthScale` is for test runs only.
 */
export async function startFullDocument(
  userId: string,
  projectId: string,
  setupInput: SetupInput,
  options: { lengthScale?: number; schedule?: boolean } = {},
): Promise<StartResult> {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    select: { id: true, topic: true, title: true, projectType: true, schoolFormat: true, formatCache: true, briefJson: true, briefConfirmedAt: true, citationStyle: true },
  });
  if (!project) return { ok: false, message: E.notFound };
  const action = fullDocumentActionFor(project.projectType);
  const requestedPart = action && setupInput.upTo ? defaultPreviewPricer(action, project.projectType, setupInput.upTo) : undefined;
  const check = await canStartFullDocument(userId, project.projectType, { partOf: requestedPart });
  if (!check.ok) return { ok: false, message: check.message, reason: check.reason };
  const brief = storedBrief(project);
  if (!brief) return { ok: false, message: E.needBrief, reason: "BRIEF", needs: [{ field: "brief", label: E.needBriefFields }] };
  const running = await activeDocument(userId, projectId);
  if (running) return { ok: false, message: E.alreadyRunning, reason: "RUNNING", documentId: running.id };

  const sourceOrder = await sourceOrderFor(userId, projectId);
  const need = sourceMinimum(check.action, project.projectType);
  const have = sourceOrder.paperIds.length + sourceOrder.fileIds.length + (brief.own_work ? 1 : 0);
  if (have < need) return { ok: false, message: E.tooFewSources(need, have), reason: "SOURCES", needs: [{ field: "sources", label: E.needSourcesFields, have, need }] };
  const missing = missingConfig("full-chapter");
  if (missing) return { ok: false, message: missing.message };

  const { layout } = await resolveProjectLayout({
    kind: "full-document",
    project,
    documentFormat: brief.document_format,
    country: brief.country,
    instructions: setupInput.instructions,
    citationStyle: citationStyleOf(project.citationStyle),
    read: true,
  });
  // The school's body, front pages and formatting are already in the layout (a layer before the student's own format).
  const template = layout.template;
  const workType = project.projectType ?? "";
  const lengthScale = options.lengthScale && options.lengthScale > 0 && options.lengthScale <= 1 ? options.lengthScale : undefined;
  const plan = planSegments(template, { workType, studyType: setupInput.studyType, lengthScale });
  const { upTo: requested, ...input } = setupInput;
  const freePreview = check.preview && !check.part;
  const upTo = !freePreview && requested && requested < chapterCount(plan) ? requested : undefined;
  const partial = freePreview || upTo !== undefined;
  const setup: DocumentSetup = {
    ...input,
    sourceOrder,
    price: check.fullPrice,
    ...(partial ? { preview: true } : {}),
    ...(upTo ? { upTo } : {}),
    ...(lengthScale ? { lengthScale } : {}),
  };
  const unlocked = partial ? previewKeys(plan, upTo) : null;

  const doc = await db.fullDocument.create({
    data: {
      projectId,
      userId,
      workType,
      templateSnapshot: template as object,
      status: "setup",
      higherDegree: isHigherDegree(workType),
      coinAction: check.action,
      setup: setup as object,
      segments: {
        create: plan.map((s) => ({ key: s.key, order: s.order, kind: s.kind, title: s.title, status: !unlocked || unlocked.has(s.key) ? "queued" : "locked" })),
      },
    },
    select: { id: true },
  });
  let held: number;
  try {
    const reserved = await reserveFullDocument(userId, doc.id, check.action, {
      previewOf: (full) => previewPrice(check.action, plan, full),
      partOf: upTo ? (full) => previewPrice(check.action, plan, full, upTo) : undefined,
    });
    if (Boolean(reserved.preview) !== partial) throw new GateError("NEED_UPGRADE", E.planChanged, reserved.wallet);
    held = reserved.price;
  } catch (error) {
    await db.fullDocument.delete({ where: { id: doc.id } }).catch(() => {});
    if (error instanceof GateError) return { ok: false, message: error.message, reason: error.reason };
    throw error;
  }
  await db.fullDocument.update({ where: { id: doc.id }, data: { status: "running" } });
  log("started", { documentId: doc.id, action: check.action, segments: plan.length, price: held, preview: check.preview, upTo: upTo ?? null });
  if (options.schedule !== false) await continueDocument(doc.id);
  return { ok: true, documentId: doc.id };
}

/* ---------------------------------------------------------------- advancing */

export type AdvanceResult = { continue: boolean };

/** Schedules the next segment in its own invocation (or runs the chain here when that is not possible). */
export async function continueDocument(documentId: string, options: { fallback?: "local" | "none" } = {}): Promise<"requested" | "local" | "failed"> {
  return requestAdvance(documentId, () => runChain(documentId), "documents", options);
}

/** Runs segments one after another in this process until the document waits, fails or finishes. */
export async function runChain(documentId: string, maxSteps = 60): Promise<void> {
  for (let i = 0; i < maxSteps; i++) {
    const result = await advanceOnce(documentId);
    if (!result.continue) return;
  }
}

/**
 * Advances a document by at most one segment: runs the next runnable segment, or records that the
 * document waits (for an upload or an approval), or assembles it when every segment is done.
 */
export async function advanceOnce(documentId: string): Promise<AdvanceResult> {
  const doc = await loadDocument(documentId);
  if (!doc || doc.status === "setup" || isSettled(doc.status)) return { continue: false };
  const ready = await readyUploadIds(doc);
  const step = nextStep(doc.segments.map((s) => ({ key: s.key, order: s.order, kind: s.kind, status: s.status, uploadReady: s.uploadFileIds.some((id) => ready.has(id)) })));
  switch (step.type) {
    case "done":
      await finishDocument(doc);
      return { continue: false };
    case "preview":
      await finishDocument(doc, { preview: true });
      return { continue: false };
    case "busy":
      return { continue: false };
    case "failed":
      await failDocument(doc.id, E.failed);
      return { continue: false };
    case "wait": {
      const segment = doc.segments.find((s) => s.key === step.key)!;
      await db.$transaction([
        ...(segment.status === "queued" ? [db.documentSegment.update({ where: { id: segment.id }, data: { status: step.status } })] : []),
        db.fullDocument.updateMany({ where: { id: doc.id, status: { notIn: FINISHED } }, data: { status: step.status } }),
      ]);
      // The upload may have become ready while this was deciding to wait; its "ready" signal found nothing to resume.
      if (step.status === "awaiting_upload") {
        const nowReady = await readyUploadIds(doc);
        if (segment.uploadFileIds.some((id) => nowReady.has(id))) {
          await db.fullDocument.updateMany({ where: { id: doc.id, status: "awaiting_upload" }, data: { status: "running" } });
          return { continue: true };
        }
      }
      return { continue: false };
    }
    case "run":
      return runSegment(doc, step.key);
  }
}

/** The memory as it stood before a segment: from the latest finished segment before it, else seeded from the setup. */
function memoryBefore(doc: DocRow, order: number): ProjectMemory {
  const earlier = doc.segments.filter((s) => s.order < order && s.status === "complete" && s.memory).sort((a, b) => b.order - a.order)[0];
  return earlier ? readMemory(earlier.memory) : seedMemory(readSetup(doc.setup));
}

function doneSegments(doc: DocRow, plan: PlannedSegment[], before: number): DoneSegment[] {
  return doc.segments
    .filter((s) => s.order < before && (s.status === "complete" || s.status === "awaiting_approval") && s.content)
    .map((s) => ({
      key: s.key,
      kind: s.kind,
      role: findPlanned(plan, s.key)?.role ?? "chapter",
      title: s.title,
      content: s.content ?? "",
      rawContent: s.rawContent ?? s.content ?? "",
      references: referencesOf(s.references),
    }));
}

async function runSegment(doc: DocRow, key: string): Promise<AdvanceResult> {
  const row = doc.segments.find((s) => s.key === key)!;
  const plan = planOf(doc);
  const planned = findPlanned(plan, key);
  if (!planned) {
    await persist("segment_failed", () => db.documentSegment.update({ where: { id: row.id }, data: { status: "failed", error: E.planMissing } }));
    await failDocument(doc.id, E.planMissing);
    return { continue: false };
  }
  const claimed = await db.documentSegment.updateMany({
    where: { id: row.id, status: row.status },
    data: { status: "writing", attempts: { increment: 1 }, error: null },
  });
  if (!claimed.count) return { continue: false };

  // A chapter the student chose to have written without an upload: a normal written chapter, labelled.
  const placeholder = planned.kind === "fit_upload" && row.kind === "write";
  const segment: PlannedSegment = {
    ...planned,
    kind: row.kind as PlannedSegment["kind"],
    task: row.kind === "fit_upload" ? "full-fit-upload" : placeholder ? chapterTask(doc.workType, planned.number ?? 1) : planned.task,
    ...(placeholder && !planned.aiLabel ? { aiLabel: E.placeholderLabel } : {}),
  };
  const usage: UsageRecord[] = [];
  const startedAt = Date.now();
  let generationId: string | null = null;
  // Everything after the claim is inside the try: whatever goes wrong ends in a saved failure, never a segment left "writing".
  try {
    const route = resolveRoute(segment.task);
    // The status update and the generation row do not depend on each other, so they share one round trip.
    const [, generation] = await Promise.all([
      db.fullDocument.updateMany({ where: { id: doc.id, status: { notIn: FINISHED } }, data: { status: "running", handoffs: 0 } }),
      db.generation.create({
        data: {
          userId: doc.userId,
          projectId: doc.projectId,
          task: segment.task,
          provider: route.provider,
          model: route.model,
          promptVersion: PROMPT_VERSION,
          status: "streaming",
          inputPaperIds: readSetup(doc.setup).sourceOrder.paperIds,
          coinAction: doc.coinAction,
          coinCost: null,
          section: row.key,
        },
        select: { id: true },
      }),
    ]);
    generationId = generation.id;
    await db.documentSegment.update({ where: { id: row.id }, data: { generationId: generation.id } });

    const meta = segmentMeta(row.checks);
    const { output, memory } = await withDeadline((signal) => executeSegment(doc, row, segment, { ...contextFor(doc, plan, usage), signal }, meta));
    return await saveSuccess(doc, row, segment, plan, { generationId: generation.id, output, memory, usage, startedAt, meta });
  } catch (error) {
    return saveFailure(doc, row, segment, { generationId, error, usage, startedAt });
  }
}

async function executeSegment(
  doc: DocRow,
  row: DocumentSegment,
  segment: PlannedSegment,
  ctx: WriteContext,
  meta: SegmentMeta,
): Promise<{ output: SegmentOutput; memory: ProjectMemory }> {
  const memory = memoryBefore(doc, row.order);
  const done = doneSegments(doc, ctx.plan, row.order);
  switch (segment.role) {
    case "prelims":
      return { output: await writePrelims(ctx), memory };
    case "abstract":
      return { output: await writeAbstract(ctx, { memory, done }), memory };
    case "consistency":
      return { output: await runConsistency(ctx, { memory, done }), memory };
    case "chapter": {
      const output =
        row.kind === "fit_upload"
          ? await fitUpload(ctx, segment, { fileIds: row.uploadFileIds, memory })
          : await writeChapter(ctx, segment, {
              memory,
              done,
              revision: meta.revision && row.rawContent ? { instructions: meta.revision, previous: row.rawContent } : undefined,
              saved: meta.revision ? undefined : meta.batches,
              onBatch: async (parts) => {
                await db.documentSegment.update({ where: { id: row.id }, data: { checks: withMeta(null, { ...meta, batches: parts }) } });
              },
            });
      const next = await extractMemory(ctx, { memory, title: segment.title, rawContent: output.rawContent, references: output.references ?? [] });
      return { output, memory: next };
    }
  }
}

function totalsOf(usage: UsageRecord[]) {
  return usage.reduce(
    (t, u) => ({
      inputTokens: t.inputTokens + u.inputTokens,
      outputTokens: t.outputTokens + u.outputTokens,
      cacheReadTokens: t.cacheReadTokens + u.cacheReadTokens,
      cacheWriteTokens: t.cacheWriteTokens + u.cacheWriteTokens,
    }),
    { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
  );
}

function usageRows(usage: UsageRecord[], userId: string, generationId: string) {
  return usage.map((u) => ({
    userId,
    generationId,
    task: u.task,
    provider: u.provider,
    model: u.model,
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    cacheReadTokens: u.cacheReadTokens,
    costUsd: usageCostUsd(u).toFixed(6),
  }));
}

async function saveSuccess(
  doc: DocRow,
  row: DocumentSegment,
  segment: PlannedSegment,
  plan: PlannedSegment[],
  input: { generationId: string; output: SegmentOutput; memory: ProjectMemory; usage: UsageRecord[]; startedAt: number; meta: SegmentMeta },
): Promise<AdvanceResult> {
  const { output, usage } = input;
  const costUsd = roundUsd(usage.reduce((sum, u) => sum + usageCostUsd(u), 0));
  const approval = doc.higherDegree && segment.role === "chapter" && row.kind === "write";
  const status = approval ? "awaiting_approval" : "complete";
  const references = output.references ?? [];
  const fixes = output.fixes ?? [];
  await db.$transaction(
    [
      db.generation.update({
        where: { id: input.generationId },
        data: {
          status: "complete",
          content: output.content,
          rawContent: output.rawContent,
          references: { entries: references, sourceOrder: readSetup(doc.setup).sourceOrder } as object,
          model: output.model,
          ...totalsOf(usage),
          costEstimateUsd: costUsd.toFixed(6),
          latencyMs: Date.now() - input.startedAt,
        },
      }),
      db.usageEvent.createMany({ data: usageRows(usage, doc.userId, input.generationId) }),
      db.documentSegment.update({
        where: { id: row.id },
        data: {
          status,
          content: output.content,
          rawContent: output.rawContent,
          references: { entries: references } as object,
          memory: input.memory as object,
          checks: withMeta(output.checks ?? null, { rewrites: input.meta.rewrites }),
          error: null,
        },
      }),
      // Progress marker: "idle" is measured from here, so the hand-off to the next segment has a fresh clock.
      db.fullDocument.updateMany({ where: { id: doc.id, status: { notIn: FINISHED } }, data: { handoffs: 0 } }),
      ...fixes.flatMap((fix) => {
        const target = doc.segments.find((s) => s.key === fix.key);
        return target
          ? [db.documentSegment.update({ where: { id: target.id }, data: { content: fix.content, rawContent: fix.rawContent, references: { entries: fix.references } as object } })]
          : [];
      }),
    ],
    SAVE_TX,
  );
  log("segment_done", { documentId: doc.id, key: row.key, kind: row.kind, ms: Date.now() - input.startedAt, costUsd, fixes: fixes.length });

  // The segment is saved: nothing below may send it back to "queued". A failure here is logged and the run goes on,
  // and the recovery sweep re-checks anything left behind.
  try {
    // A rewrite of a chapter already charged is free (the charge is idempotent per segment).
    const fresh = await db.fullDocument.findUnique({ where: { id: doc.id }, select: { status: true } });
    if (fresh && fresh.status !== "cancelled") {
      const share = planShares(doc.coinAction as FullDocumentAction, plan, readSetup(doc.setup).price).get(row.key) ?? 0;
      try {
        await chargeSegment(doc.userId, doc.id, row.id, share, { apiCostUsd: costUsd });
      } catch (error) {
        console.error(JSON.stringify({ event: "full_document.charge_failed", documentId: doc.id, key: row.key, ...describeError(error) }));
      }
    }
    if (!fresh || FINISHED_STATUSES.has(fresh.status)) return { continue: false };
    if (approval) {
      await db.fullDocument.updateMany({ where: { id: doc.id, status: { notIn: FINISHED } }, data: { status: "awaiting_approval" } });
      return { continue: false };
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "full_document.after_save_failed", documentId: doc.id, key: row.key, ...describeError(error) }));
    return { continue: !approval };
  }
  return { continue: true };
}

const OUTPUT_FAILED = OUTPUT_COPY.errors.failed;

/** The message the student sees for a failed segment: specific where it is safe to be, generic otherwise. */
function failureMessage(error: unknown): string {
  if (error instanceof StageTimeoutError) return E.timeout;
  if (error instanceof GenerationInputError) return error.message;
  if (error instanceof AIConfigError) return E.notConfigured;
  const message = publicErrorMessage(error);
  return message === OUTPUT_FAILED ? E.failed : message;
}

async function saveFailure(
  doc: DocRow,
  row: DocumentSegment,
  segment: PlannedSegment,
  input: { generationId: string | null; error: unknown; usage: UsageRecord[]; startedAt: number },
): Promise<AdvanceResult> {
  const { error, usage } = input;
  const timedOut = error instanceof StageTimeoutError;
  const known = error instanceof GenerationInputError || error instanceof AIConfigError;
  const message = failureMessage(error);
  // Every failure is logged with its real cause, known or not; the student sees only the safe message.
  console.error(JSON.stringify({ event: timedOut ? "full_document.segment_timeout" : "full_document.segment_failed", documentId: doc.id, key: row.key, attempt: row.attempts + 1, ...describeError(error) }));
  if (input.generationId) {
    const generationId = input.generationId;
    await persist("generation_failed", () =>
      db.$transaction(
        [
          db.generation.update({
            where: { id: generationId },
            data: {
              status: "failed",
              error: message,
              latencyMs: Date.now() - input.startedAt,
              costEstimateUsd: roundUsd(usage.reduce((sum, u) => sum + usageCostUsd(u), 0)).toFixed(6),
            },
          }),
          db.usageEvent.createMany({ data: usageRows(usage, doc.userId, generationId) }),
        ],
        SAVE_TX,
      ),
    );
  }

  // An unreadable upload waits for a new file rather than failing the document.
  if (error instanceof GenerationInputError && row.kind === "fit_upload" && segment.role === "chapter") {
    const saved = await persist("segment_waiting", () =>
      db.$transaction([
        db.documentSegment.update({ where: { id: row.id }, data: { status: "awaiting_upload", uploadFileIds: [], error: message, attempts: 0 } }),
        db.fullDocument.updateMany({ where: { id: doc.id, status: { notIn: FINISHED } }, data: { status: "awaiting_upload" } }),
      ]),
    );
    if (saved) return { continue: false };
  }
  const attempts = row.attempts + 1;
  if (attempts < MAX_SEGMENT_ATTEMPTS && !known && !timedOut) {
    if (await persist("segment_requeue", () => db.documentSegment.update({ where: { id: row.id }, data: { status: "queued" } }))) return { continue: true };
  }
  // The final state must land: retried here, and the sweep fails any segment still "writing" past its limit.
  await persist("segment_failed", () => db.documentSegment.update({ where: { id: row.id }, data: { status: "failed", error: message } }));
  await failDocument(doc.id, message);
  return { continue: false };
}

/** Marks the document failed and releases what it still holds. */
async function failDocument(documentId: string, message: string) {
  let moved: { count: number } = { count: 0 };
  await persist("document_failed", async () => {
    moved = await db.fullDocument.updateMany({ where: { id: documentId, status: { notIn: FINISHED } }, data: { status: "failed", error: message } });
  });
  if (moved.count) {
    await releaseFullDocument(documentId).catch((error) => console.error(JSON.stringify({ event: "full_document.release_failed", documentId, ...describeError(error) })));
    log("failed", { documentId, message });
  }
}

/**
 * Assembles the finished document into one hidden output (chapters in order, references merged and
 * sorted the template's way, the student's own chapters marked so they are never rewritten), completes
 * the document and releases any rounding remainder. A preview assembles only the chapters written so far
 * and moves the document to "preview" (not finished: an upgrade continues it).
 */
async function finishDocument(doc: DocRow, options: { preview?: boolean } = {}) {
  if (doc.outputId) return;
  const plan = planOf(doc);
  const template = doc.templateSnapshot as ResolvedTemplate;
  const chapters = doc.segments
    .filter((s) => findPlanned(plan, s.key)?.role === "chapter" && (!options.preview || s.status === "complete"))
    .sort((a, b) => a.order - b.order);
  const profile = docTypeProfile(schoolOf(doc.workType, doc.project.schoolFormat), doc.workType);
  // Deterministic format problems are put right in code, never left to the model.
  const content = applyCodeFixes(joinSegments(chapters.map((c) => c.content)), profile?.rules);
  const rawContent = applyCodeFixes(joinSegments(chapters.map((c) => c.rawContent ?? c.content)), profile?.rules);
  const merged = mergeReferences(doc.segments.map((s) => referencesOf(s.references)));
  // Labels (a, b, c; initials for shared surnames) are decided once, over every source cited anywhere.
  const citedIds = merged.filter((e) => e.cited && !e.paperId.startsWith("file:")).map((e) => e.paperId);
  const paperRows = citedIds.length ? await db.paper.findMany({ where: { id: { in: citedIds } } }) : [];
  const entries = sortReferences(relabelReferences(merged, new Map(paperRows.map((p) => [p.id, p])), profile?.citationStyle === "unizik" ? UNIZIK_SPEC : DEFAULT_SPEC), template.formatting.citation.sort_order, rawContent);
  const abstractRow = doc.segments.find((s) => findPlanned(plan, s.key)?.role === "abstract" && s.status === "complete");
  const checklist = runChecks({
    body: content,
    abstract: abstractRow ? abstractTextOf(abstractRow.rawContent) : null,
    listedKeys: entries.filter((e) => e.cited).map((e) => e.paperId),
    rules: profile?.rules,
    abstractRules: profile?.abstract,
  });
  const notes = generationNotes(
    doc.segments.map((s) => s.checks),
    { cited: entries.filter((e) => e.cited).length, bodyWords: countWords(content), target: docTypeProfile(schoolOf(doc.workType, doc.project.schoolFormat), doc.workType)?.sourceTarget },
  );
  const ownChapters = isChapteredWorkType(doc.workType)
    ? chapters.filter((c) => c.kind === "fit_upload").map((c) => `chapter-${findPlanned(plan, c.key)?.number ?? 0}`)
    : [];
  const generations = await db.generation.findMany({
    where: { id: { in: doc.segments.flatMap((s) => (s.generationId ? [s.generationId] : [])) } },
    select: { inputTokens: true, outputTokens: true, cacheReadTokens: true, cacheWriteTokens: true, costEstimateUsd: true },
  });
  const route = resolveRoute("full-chapter");
  const quality = priorityDocument(doc) ? documentQuality(doc.segments.map((s) => s.checks), entries) : null;
  await db.$transaction(async (tx) => {
    const fresh = await tx.fullDocument.findUnique({ where: { id: doc.id }, select: { status: true, outputId: true } });
    if (!fresh || fresh.outputId || isSettled(fresh.status)) return;
    const output = await tx.generation.create({
      data: {
        userId: doc.userId,
        projectId: doc.projectId,
        task: FULL_DOCUMENT_TASK,
        provider: route.provider,
        model: route.model,
        promptVersion: PROMPT_VERSION,
        status: "complete",
        content,
        rawContent,
        references: { entries, sourceOrder: readSetup(doc.setup).sourceOrder, ownChapters, notes, checklist } as object,
        ...(quality ? { validation: { quality } as object } : {}),
        inputPaperIds: readSetup(doc.setup).sourceOrder.paperIds,
        inputTokens: generations.reduce((s, g) => s + g.inputTokens, 0),
        outputTokens: generations.reduce((s, g) => s + g.outputTokens, 0),
        cacheReadTokens: generations.reduce((s, g) => s + g.cacheReadTokens, 0),
        cacheWriteTokens: generations.reduce((s, g) => s + g.cacheWriteTokens, 0),
        costEstimateUsd: roundUsd(generations.reduce((s, g) => s + Number(g.costEstimateUsd ?? 0), 0)).toFixed(6),
      },
      select: { id: true },
    });
    await tx.fullDocument.update({
      where: { id: doc.id },
      data: options.preview ? { status: "preview", outputId: output.id, error: null } : { status: "complete", completedAt: new Date(), outputId: output.id, error: null },
    });
  }, SAVE_TX);
  await releaseFullDocument(doc.id).catch(() => {});
  log(options.preview ? "preview" : "complete", { documentId: doc.id });
}

/* ---------------------------------------------------------------- student actions */

export type ActionResult = { ok: true } | { ok: false; message: string };

async function ownedDocument(userId: string, documentId: string) {
  return db.fullDocument.findFirst({ where: { id: documentId, userId }, include: { segments: { orderBy: { order: "asc" } } } });
}

/** Approves a higher-degree chapter waiting for approval and moves on to the next segment. */
export async function approveSegment(userId: string, documentId: string, key: string): Promise<ActionResult> {
  const doc = await ownedDocument(userId, documentId);
  if (!doc) return { ok: false, message: E.notFound };
  if (FINISHED_STATUSES.has(doc.status)) return { ok: false, message: E.finished };
  const moved = await db.documentSegment.updateMany({ where: { documentId, key, status: "awaiting_approval" }, data: { status: "complete" } });
  if (!moved.count) return { ok: false, message: E.notWaiting };
  await db.fullDocument.updateMany({ where: { id: documentId, status: { notIn: FINISHED } }, data: { status: "running" } });
  await continueDocument(documentId);
  return { ok: true };
}

/** Rewrites a higher-degree chapter waiting for approval with the student's instructions (free, at most two per chapter). */
export async function rewriteSegment(userId: string, documentId: string, key: string, instructions: string): Promise<ActionResult> {
  const text = instructions.trim();
  if (!text || text.length > 1000) return { ok: false, message: E.invalid };
  const doc = await ownedDocument(userId, documentId);
  if (!doc) return { ok: false, message: E.notFound };
  if (FINISHED_STATUSES.has(doc.status)) return { ok: false, message: E.finished };
  const segment = doc.segments.find((s) => s.key === key);
  if (!segment || segment.status !== "awaiting_approval") return { ok: false, message: E.notWaiting };
  const meta = segmentMeta(segment.checks);
  if (meta.rewrites >= MAX_SEGMENT_REWRITES) return { ok: false, message: E.noRewritesLeft };
  const moved = await db.documentSegment.updateMany({
    where: { id: segment.id, status: "awaiting_approval" },
    data: { status: "queued", attempts: 0, error: null, checks: withMeta(null, { rewrites: meta.rewrites + 1, revision: text }) },
  });
  if (!moved.count) return { ok: false, message: E.notWaiting };
  await db.fullDocument.updateMany({ where: { id: documentId, status: { notIn: FINISHED } }, data: { status: "running" } });
  await continueDocument(documentId);
  return { ok: true };
}

/** Stops a document; coins for segments not yet finished are released. */
export async function cancelDocument(userId: string, documentId: string): Promise<ActionResult> {
  const moved = await db.fullDocument.updateMany({ where: { id: documentId, userId, status: { notIn: FINISHED } }, data: { status: "cancelled" } });
  if (!moved.count) return { ok: false, message: E.finished };
  await releaseFullDocument(documentId).catch(() => {});
  log("cancelled", { documentId });
  return { ok: true };
}

/** "Try again" on a failed document: holds what is still owed and reruns from the failed segment. */
export async function retryDocument(userId: string, documentId: string): Promise<ActionResult> {
  const doc = await ownedDocument(userId, documentId);
  if (!doc) return { ok: false, message: E.notFound };
  if (doc.status !== "failed") return { ok: false, message: E.finished };
  const setup = readSetup(doc.setup);
  // A partial run owes only its share; the locked segments are paid for when they are unlocked.
  const price = setup.preview ? previewPrice(doc.coinAction as FullDocumentAction, planOf(doc), setup.price, setup.upTo) : setup.price;
  try {
    await reholdFullDocument(userId, documentId, price);
  } catch (error) {
    if (error instanceof GateError) return { ok: false, message: error.message };
    throw error;
  }
  await db.documentSegment.updateMany({ where: { documentId, status: { in: ["failed", "writing"] } }, data: { status: "queued", attempts: 0, error: null } });
  await continueDocument(documentId);
  return { ok: true };
}

/**
 * Continues a Free-plan preview after an upgrade: holds the rest of the full price (refused while the
 * plan still has previews or when the pool does not cover it), unlocks the remaining segments and runs
 * on from the next one. The preview output is detached (a new one is assembled when the document is
 * complete); its exports expire as usual.
 */
export async function unlockPreview(userId: string, documentId: string): Promise<ActionResult & { reason?: FullDocumentReason }> {
  const doc = await ownedDocument(userId, documentId);
  if (!doc) return { ok: false, message: E.notFound };
  if (doc.status !== "preview") return { ok: false, message: E.notPreview };
  const setup = readSetup(doc.setup);
  try {
    await reholdFullDocument(userId, documentId, setup.price, {
      from: "preview",
      onHeld: async (tx) => {
        await tx.documentSegment.updateMany({ where: { documentId, status: "locked" }, data: { status: "queued" } });
        const rest: Record<string, unknown> = { ...setup };
        delete rest.upTo;
        await tx.fullDocument.update({ where: { id: documentId }, data: { outputId: null, setup: { ...rest, preview: false } as object } });
      },
    });
  } catch (error) {
    if (error instanceof GateError) return { ok: false, message: error.message, reason: error.reason };
    throw error;
  }
  log("unlocked", { documentId });
  await continueDocument(documentId);
  return { ok: true };
}

/**
 * Attaches the student's own chapter file to a chapter segment (role "chapter_upload"). A chapter that
 * may be written or uploaded becomes a fitted chapter. Runs on as soon as the file's text is ready.
 */
export async function attachChapterUpload(userId: string, documentId: string, key: string, fileId: string): Promise<ActionResult> {
  const doc = await ownedDocument(userId, documentId);
  if (!doc) return { ok: false, message: E.notFound };
  if (FINISHED_STATUSES.has(doc.status)) return { ok: false, message: E.finished };
  const planned = findPlanned(planOf(doc), key);
  const segment = doc.segments.find((s) => s.key === key);
  if (!planned || !segment || !planned.upload || !["queued", "awaiting_upload"].includes(segment.status)) return { ok: false, message: E.notWaiting };
  const file = await db.projectFile.findFirst({ where: { id: fileId, userId, projectId: doc.projectId }, select: { id: true, status: true } });
  if (!file || file.status === "failed") return { ok: false, message: E.fileNotFound };
  await db.$transaction([
    db.projectFile.update({ where: { id: file.id }, data: { role: "chapter_upload" } }),
    db.documentSegment.update({ where: { id: segment.id }, data: { kind: "fit_upload", uploadFileIds: [file.id], error: null } }),
  ]);
  if (file.status === "ready") await resumeIfWaiting(documentId);
  return { ok: true };
}

/** Removes an optional chapter upload before it is used: the chapter is written instead. */
export async function removeChapterUpload(userId: string, documentId: string, key: string): Promise<ActionResult> {
  const doc = await ownedDocument(userId, documentId);
  if (!doc) return { ok: false, message: E.notFound };
  const planned = findPlanned(planOf(doc), key);
  const segment = doc.segments.find((s) => s.key === key);
  if (!planned || !segment || !["queued", "awaiting_upload"].includes(segment.status)) return { ok: false, message: E.notWaiting };
  await db.documentSegment.update({
    where: { id: segment.id },
    data: { kind: planned.kind, uploadFileIds: [], ...(planned.kind === "write" ? { status: "queued" } : {}) },
  });
  if (planned.kind === "write") await resumeIfWaiting(documentId);
  return { ok: true };
}

/** Continues a document waiting for an upload (when the upload it waits for may now be ready). */
async function resumeIfWaiting(documentId: string) {
  const moved = await db.fullDocument.updateMany({ where: { id: documentId, status: "awaiting_upload" }, data: { status: "running" } });
  if (moved.count) await continueDocument(documentId);
}

/** Called when an uploaded file finished processing: continues the document waiting for it. */
export async function chapterUploadReady(fileId: string): Promise<void> {
  const segments = await db.documentSegment.findMany({
    where: { uploadFileIds: { has: fileId }, status: { in: ["queued", "awaiting_upload"] } },
    select: { documentId: true },
  });
  for (const documentId of new Set(segments.map((s) => s.documentId))) await resumeIfWaiting(documentId);
}

/* ---------------------------------------------------------------- recovery */

export type SweepOptions = {
  documentId?: string;
  /** The student asked to retry a stalled step: shorter limits, so a stage that is merely slow is not left waiting. */
  force?: boolean;
};

export type SweepResult = { retried: number; failed: number; continued: number; resumed: number; started: number };

/**
 * Recovery for documents that stopped moving without reaching a final state. Run by the progress page's
 * poll, the 10-minute watch and the daily clean-up.
 *  - A segment still "writing" after `STUCK_MS` was interrupted: it gets one more try; a segment already tried
 *    `MAX_SEGMENT_ATTEMPTS` times fails its document with "Try again".
 *  - A running document with no segment writing and no change for `HANDOFF_IDLE_MS` lost its hand-off to the
 *    next segment: it is continued, and after `MAX_HANDOFFS` lost hand-offs it fails with a message.
 *  - A document still in "setup" after `SETUP_STALE_MS` never finished starting: it fails and its hold is released.
 *  - A document waiting for an upload that is already ready is continued.
 */
export async function resumeStuckDocuments(now = new Date(), scope: SweepOptions = {}): Promise<SweepResult> {
  const cutoff = new Date(now.getTime() - (scope.force ? 30_000 : STUCK_MS));
  const idleCutoff = new Date(now.getTime() - (scope.force ? 0 : HANDOFF_IDLE_MS));
  const setupCutoff = new Date(now.getTime() - SETUP_STALE_MS);
  const only = scope.documentId ? { documentId: scope.documentId } : {};
  const result: SweepResult = { retried: 0, failed: 0, continued: 0, resumed: 0, started: 0 };

  const stuck = await db.documentSegment.findMany({
    where: { status: "writing", updatedAt: { lt: cutoff }, ...only, document: { status: { notIn: FINISHED } } },
    select: { id: true, documentId: true, attempts: true },
    take: 50,
  });
  for (const s of stuck) {
    if (s.attempts < MAX_SEGMENT_ATTEMPTS) {
      const moved = await db.documentSegment.updateMany({ where: { id: s.id, status: "writing" }, data: { status: "queued" } });
      if (moved.count) {
        result.retried++;
        await continueDocument(s.documentId);
      }
    } else {
      const moved = await db.documentSegment.updateMany({ where: { id: s.id, status: "writing" }, data: { status: "failed", error: E.stuck } });
      if (moved.count) {
        result.failed++;
        await failDocument(s.documentId, E.stuck);
      }
    }
  }

  const idle = await db.fullDocument.findMany({
    where: {
      status: "running",
      updatedAt: { lt: idleCutoff },
      ...(scope.documentId ? { id: scope.documentId } : {}),
      segments: { none: { status: "writing" } },
    },
    select: { id: true, handoffs: true },
    take: 20,
  });
  for (const d of idle) {
    if (d.handoffs >= MAX_HANDOFFS) {
      await failDocument(d.id, E.handoff);
      result.failed++;
      continue;
    }
    await db.fullDocument.updateMany({ where: { id: d.id, status: "running" }, data: { handoffs: { increment: 1 } } });
    log("handoff_retried", { documentId: d.id, attempt: d.handoffs + 1 });
    await continueDocument(d.id);
    result.continued++;
  }

  const unstarted = await db.fullDocument.findMany({
    where: { status: "setup", updatedAt: { lt: scope.force ? now : setupCutoff }, ...(scope.documentId ? { id: scope.documentId } : {}) },
    select: { id: true },
    take: 20,
  });
  for (const d of unstarted) {
    await failDocument(d.id, E.setupStuck);
    result.started++;
  }

  const waiting = await db.fullDocument.findMany({
    where: { status: "awaiting_upload", ...(scope.documentId ? { id: scope.documentId } : {}) },
    select: { id: true },
    take: 20,
  });
  for (const d of waiting) {
    const full = await loadDocument(d.id);
    if (!full) continue;
    const ready = await readyUploadIds(full);
    const first = full.segments.sort((x, y) => x.order - y.order).find((s) => s.status !== "complete");
    if (first && first.uploadFileIds.some((id) => ready.has(id))) {
      await resumeIfWaiting(d.id);
      result.resumed++;
    }
  }
  return result;
}

/** "Retry this step" on a document that stopped moving: checks it now with the short limits. */
export async function nudgeDocument(userId: string, documentId: string): Promise<ActionResult> {
  const doc = await ownedDocument(userId, documentId);
  if (!doc) return { ok: false, message: E.notFound };
  if (FINISHED_STATUSES.has(doc.status)) return { ok: false, message: E.finished };
  await resumeStuckDocuments(new Date(), { documentId, force: true });
  return { ok: true };
}

/**
 * Needs Input, second way out: carry on without the student's own chapter. The chapter becomes a written
 * chapter, labelled as a placeholder (or with its template label), and the run continues.
 */
export async function continueWithPlaceholder(userId: string, documentId: string, key: string): Promise<ActionResult> {
  const doc = await ownedDocument(userId, documentId);
  if (!doc) return { ok: false, message: E.notFound };
  if (FINISHED_STATUSES.has(doc.status)) return { ok: false, message: E.finished };
  const segment = doc.segments.find((s) => s.key === key);
  const planned = findPlanned(planOf(doc), key);
  if (!segment || !planned || planned.role !== "chapter" || !["queued", "awaiting_upload"].includes(segment.status)) return { ok: false, message: E.notWaiting };
  await db.documentSegment.update({ where: { id: segment.id }, data: { kind: "write", uploadFileIds: [], status: "queued", error: null, attempts: 0 } });
  await resumeIfWaiting(documentId);
  return { ok: true };
}

/* ---------------------------------------------------------------- queries */

/** The full documents of a project, newest first (for the project page). */
export async function listProjectDocuments(userId: string, projectId: string) {
  return db.fullDocument.findMany({
    where: { userId, projectId },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, coinAction: true, createdAt: true, completedAt: true, outputId: true },
    take: 20,
  });
}

/** One document with its segments for the progress page and the status API. */
export async function getDocumentView(userId: string, documentId: string) {
  const doc = await db.fullDocument.findFirst({
    where: { id: documentId, userId },
    include: {
      segments: { orderBy: { order: "asc" } },
      project: { select: { id: true, title: true, topic: true, projectType: true } },
    },
  });
  if (!doc) return null;
  const plan = planOf(doc);
  const fileIds = doc.segments.flatMap((s) => s.uploadFileIds);
  const files = fileIds.length
    ? await db.projectFile.findMany({ where: { id: { in: fileIds }, userId }, select: { id: true, originalName: true, status: true, error: true } })
    : [];
  const fileById = new Map(files.map((f) => [f.id, f]));
  const setup = readSetup(doc.setup);
  const action = doc.coinAction as FullDocumentAction;
  return {
    id: doc.id,
    projectId: doc.projectId,
    projectTitle: doc.project.title || doc.project.topic,
    status: doc.status,
    error: doc.error,
    higherDegree: doc.higherDegree,
    action,
    coinsReserved: doc.coinsReserved,
    coinsCharged: doc.coinsCharged,
    /** What this run costs: the preview's share while it is a preview, else the full price. */
    price: setup.preview ? previewPrice(action, plan, setup.price, setup.upTo) : setup.price,
    preview: Boolean(setup.preview),
    upTo: setup.upTo ?? null,
    /** Coins still owed for the whole document (held when a preview is continued). */
    remainingPrice: Math.max(0, setup.price - doc.coinsCharged),
    outputId: doc.outputId,
    createdAt: doc.createdAt,
    completedAt: doc.completedAt,
    segments: doc.segments.map((s) => {
      const planned = findPlanned(plan, s.key);
      const meta = segmentMeta(s.checks);
      return {
        id: s.id,
        key: s.key,
        order: s.order,
        kind: s.kind,
        role: planned?.role ?? "chapter",
        title: s.title,
        status: s.status,
        error: s.error,
        coins: s.coins,
        content: s.content,
        references: referencesOf(s.references),
        checks: s.checks,
        rewrites: meta.rewrites,
        upload: planned?.upload ?? null,
        files: s.uploadFileIds.flatMap((id) => (fileById.get(id) ? [fileById.get(id)!] : [])),
      };
    }),
  };
}

export type DocumentView = NonNullable<Awaited<ReturnType<typeof getDocumentView>>>;

/** The abstract paragraph of a stored abstract segment (`{ abstract, keywords }` JSON), or null. */
function abstractTextOf(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const value = (JSON.parse(raw) as { abstract?: unknown }).abstract;
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}
