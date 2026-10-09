import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { validateCitations, type CitationReport } from "@/lib/ai/citations";
import { generate } from "@/lib/ai/generate";
import { resolveRoute } from "@/lib/ai/models";
import { buildPrompt, PROMPT_VERSION } from "@/lib/ai/prompts";
import { roundUsd } from "@/lib/billing/cost";
import { GateError } from "@/lib/billing/errors";
import { chargeAction, previewActions, reserveAction } from "@/lib/billing/gate";
import type { ReasonCode, WalletSummary } from "@/lib/billing/types";
import { storedBrief } from "@/lib/brief/schema";
import type { FullDocumentAction } from "@/lib/billing/full-document";
import { OUTPUT_COPY } from "@/lib/copy";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { db } from "@/lib/db";
import { documentNounFor } from "@/lib/full-document/types";
import { GenerationInputError, missingConfig, publicErrorMessage } from "@/lib/generation/config";
import { summariseReport, toDisplayContent } from "@/lib/generation/render";
import type { UsageRecord } from "@/lib/generation/store";
import { FULL_DOCUMENT_TASK, outputKindOf, type SourceOrder, type StoredReference } from "@/lib/generation/types";
import { validationOptionsFor, type ChapterPart } from "@/lib/it-report/report";
import { refreshCitedFlags, rewriteContext, rewriteVerified, usageCost, usageRow } from "@/lib/it-report/rewrite";
import { keepsVersions, snapshotOutput } from "@/lib/versions/history";
import { normaliseRewrittenUnit, outlineUnits, replaceUnit, unitLabel, type Unit } from "./outline";
import { readPageMap, type PageMap } from "./page-map";
import { citedReserve, reservePapers, withAddedEntries, withReserve } from "./reserve";
import { placeItems, sectionInstruction } from "./place";
import {
  CORRECTABLE_TASKS,
  CORRECTION_SECTION_PREFIX,
  correctionsHref,
  MAX_ROUND_SECTIONS,
  ROUND_PARALLEL,
  STUCK_AFTER_MS,
  type CorrectionItem,
  type CorrectionPreview,
  type RoundSection,
  type RoundStatus,
  type RoundView,
} from "./types";

const E = CORRECTIONS_COPY.errors;
const EDIT_TASK = "edit" as const;
const ACTION = "correction" as const;
const RETRY_NOTE =
  "\n\nNote: the previous revision could not be verified. Copy every source label exactly as it appears in the section or the sources, and do not add author names, years, DOIs or new labels.";

type StoredRefs = { entries?: StoredReference[]; sourceOrder?: SourceOrder; ownChapters?: string[] } | null;

export type CorrectionTarget = {
  id: string;
  projectId: string;
  task: string;
  content: string;
  rawContent: string;
  references: unknown;
  inputPaperIds: string[];
  pageMap: PageMap | null;
  topic: string;
  project: { topic: string; briefJson: unknown; briefConfirmedAt: Date | null };
  units: Unit[];
};

export type Fail = { ok: false; message: string; reason?: ReasonCode; status: number; wallet?: WalletSummary };

const ownChaptersOf = (references: unknown) => (references as StoredRefs)?.ownChapters;

/** The user's finished, correctable output, or a reason it cannot be corrected. */
export async function loadTarget(userId: string, outputId: string, projectId?: string): Promise<CorrectionTarget | Fail> {
  const output = await db.generation.findFirst({
    where: { id: outputId, userId, ...(projectId ? { projectId } : {}), task: { in: [...CORRECTABLE_TASKS] } },
    select: {
      id: true,
      projectId: true,
      task: true,
      status: true,
      content: true,
      rawContent: true,
      references: true,
      inputPaperIds: true,
      pageMap: true,
      project: { select: { topic: true, briefJson: true, briefConfirmedAt: true } },
    },
  });
  if (!output) return { ok: false, message: E.notFound, status: 404 };
  if ((output.status !== "complete" && output.status !== "flagged") || !output.content || !output.rawContent) {
    return { ok: false, message: E.notCorrectable, status: 409 };
  }
  if (output.task === FULL_DOCUMENT_TASK) {
    const doc = await db.fullDocument.findFirst({ where: { outputId: output.id }, select: { status: true } });
    if (doc?.status === "preview") return { ok: false, message: E.preview, status: 409 };
  }
  const units = outlineUnits(output.content, { ownChapters: ownChaptersOf(output.references) });
  if (!units.some((u) => !u.locked)) return { ok: false, message: E.noSections, status: 409 };
  return {
    ...output,
    content: output.content,
    rawContent: output.rawContent,
    pageMap: readPageMap(output.pageMap),
    topic: output.project.topic,
    units,
  };
}

export const isFail = (value: unknown): value is Fail => Boolean(value && typeof value === "object" && (value as Fail).ok === false);

/** Which sections the corrections land on, the coins for each and whether the user can go ahead. */
export async function previewCorrections(userId: string, target: CorrectionTarget, items: CorrectionItem[]): Promise<CorrectionPreview> {
  const placed = placeItems(items, target.units, target.pageMap, target.content);
  const price = (await previewActions(userId, [ACTION]))[ACTION];
  return { ...placed, coinsEach: price.coins, blocked: price.blocked };
}

/** A round still running on this output (one that stopped moving long ago does not count). */
async function runningRound(generationId: string) {
  const round = await db.correctionRound.findFirst({
    where: { generationId, status: "running" },
    orderBy: { createdAt: "desc" },
    select: { id: true, updatedAt: true },
  });
  return round && Date.now() - round.updatedAt.getTime() < STUCK_AFTER_MS * 2 ? round : null;
}

/**
 * Starts a round on the chosen sections (placement is worked out again here, not taken from the
 * screen). On Pro the document as it is now is kept as a version first. Coins are charged per section
 * as each one is rewritten and checked.
 */
export async function startRound(userId: string, target: CorrectionTarget, items: CorrectionItem[], chosen: string[]): Promise<{ ok: true; roundId: string } | Fail> {
  const placed = placeItems(items, target.units, target.pageMap, target.content);
  const wanted = new Set(chosen);
  const picked = placed.sections.filter((s) => wanted.has(s.id));
  if (!picked.length) return { ok: false, message: CORRECTIONS_COPY.preview.noneChosen, status: 400 };
  if (picked.length > MAX_ROUND_SECTIONS) return { ok: false, message: CORRECTIONS_COPY.preview.tooMany(MAX_ROUND_SECTIONS), status: 400 };
  const missing = missingConfig(EDIT_TASK);
  if (missing) return { ok: false, message: publicErrorMessage(missing), status: 503 };
  const price = (await previewActions(userId, [ACTION]))[ACTION];
  if (price.blocked) return { ok: false, message: price.blocked.message, reason: price.blocked.reason as ReasonCode, status: 402 };
  if (await runningRound(target.id)) return { ok: false, message: E.busy, status: 409 };

  const byId = new Map(target.units.map((u) => [u.id, u]));
  const sections: RoundSection[] = picked.map((s) => ({ id: s.id, label: s.label, title: byId.get(s.id)!.title, items: s.items, status: "queued", coins: 0 }));
  const keepVersion = await keepsVersions(userId);
  const current = await db.generation.findUniqueOrThrow({ where: { id: target.id }, select: { content: true, rawContent: true, references: true } });
  const round = await db.$transaction(async (tx) => {
    if (keepVersion && current.content) {
      await snapshotOutput(tx, { userId, generationId: target.id, content: current.content, rawContent: current.rawContent, references: current.references, reason: "correction" });
    }
    return tx.correctionRound.create({
      data: { userId, projectId: target.projectId, generationId: target.id, items: items as object, sections: sections as object },
      select: { id: true },
    });
  });
  return { ok: true, roundId: round.id };
}

function toView(row: { id: string; status: string; sections: unknown; coins: number; createdAt: Date }): RoundView {
  return { id: row.id, status: row.status as RoundStatus, sections: row.sections as RoundSection[], coins: row.coins, createdAt: row.createdAt.toISOString() };
}

export async function getRound(userId: string, roundId: string): Promise<(RoundView & { generationId: string; projectId: string }) | null> {
  const row = await db.correctionRound.findFirst({ where: { id: roundId, userId } });
  return row ? { ...toView(row), generationId: row.generationId, projectId: row.projectId } : null;
}

/** The latest round on an output, for showing progress or "What changed" when the page is opened again. */
export async function latestRound(userId: string, generationId: string): Promise<RoundView | null> {
  const row = await db.correctionRound.findFirst({ where: { userId, generationId }, orderBy: { createdAt: "desc" } });
  return row ? toView(row) : null;
}

/**
 * Changes a round's sections with optimistic concurrency (several requests may advance the same round).
 * `change` returns the new sections, or null to leave the round as it is.
 */
async function updateRound(
  roundId: string,
  change: (sections: RoundSection[], status: RoundStatus) => { sections: RoundSection[]; status?: RoundStatus } | null,
): Promise<{ applied: boolean; row: { id: string; status: string; sections: unknown; coins: number; createdAt: Date } }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await db.correctionRound.findUniqueOrThrow({ where: { id: roundId } });
    const next = change(row.sections as RoundSection[], row.status as RoundStatus);
    if (!next) return { applied: false, row };
    const coins = next.sections.reduce((sum, s) => sum + (s.status === "done" ? s.coins : 0), 0);
    const updated = await db.correctionRound.updateMany({
      where: { id: roundId, updatedAt: row.updatedAt },
      data: { sections: next.sections as object, status: next.status ?? row.status, coins },
    });
    if (updated.count === 1) return { applied: true, row: { ...row, sections: next.sections, status: next.status ?? row.status, coins } };
  }
  const row = await db.correctionRound.findUniqueOrThrow({ where: { id: roundId } });
  return { applied: false, row };
}

function finalStatus(sections: RoundSection[]): RoundStatus {
  const done = sections.filter((s) => s.status === "done").length;
  return done === sections.length ? "complete" : done ? "partial" : "failed";
}

/**
 * Moves a round on: claims up to `ROUND_PARALLEL` waiting sections, rewrites them, and finishes the round
 * when nothing is left. The screen calls this repeatedly; a section left "writing" by a request that
 * stopped is queued again after `STUCK_AFTER_MS`.
 */
export async function advanceRound(userId: string, roundId: string): Promise<RoundView | null> {
  const round = await db.correctionRound.findFirst({ where: { id: roundId, userId } });
  if (!round) return null;
  if (round.status !== "running") return toView(round);

  const now = Date.now();
  const claimed: string[] = [];
  const claim = await updateRound(roundId, (sections, status) => {
    if (status !== "running") return null;
    claimed.length = 0;
    const next = sections.map((s) =>
      s.status === "writing" && s.startedAt && now - Date.parse(s.startedAt) > STUCK_AFTER_MS ? { ...s, status: "queued" as const, startedAt: undefined } : s,
    );
    const writing = next.filter((s) => s.status === "writing").length;
    for (const s of next) {
      if (claimed.length >= ROUND_PARALLEL - writing) break;
      if (s.status === "queued") claimed.push(s.id);
    }
    if (!claimed.length) {
      if (writing) return null;
      return { sections: next, status: finalStatus(next) };
    }
    return { sections: next.map((s) => (claimed.includes(s.id) ? { ...s, status: "writing" as const, startedAt: new Date(now).toISOString() } : s)) };
  });
  if (!claim.applied || !claimed.length) return toView(claim.row);

  const target = await loadTarget(userId, round.generationId);
  const items = round.items as CorrectionItem[];
  const sections = claim.row.sections as RoundSection[];
  await Promise.all(
    claimed.map(async (id) => {
      const section = sections.find((s) => s.id === id)!;
      const outcome = isFail(target)
        ? ({ status: "failed", error: target.message } as const)
        : await correctSection(userId, target, section, section.items.map((i) => items[i]).filter(Boolean));
      await updateRound(roundId, (current) => ({
        sections: current.map((s) => (s.id === id ? { ...s, ...outcome, startedAt: undefined } : s)),
      }));
    }),
  );

  const after = await updateRound(roundId, (current, status) => {
    if (status !== "running" || current.some((s) => s.status === "queued" || s.status === "writing")) return null;
    return { sections: current, status: finalStatus(current) };
  });
  return toView(after.row);
}

type SectionOutcome = { status: "done"; before: string; after: string; coins: number; generationId: string } | { status: "failed"; error: string; generationId?: string };

/**
 * Rewrites one section with its corrections (the `edit` task, the same sources and numbering as the
 * document), checks every source label, and splices it into the document's raw and display text; the rest
 * of the document is left byte for byte. Charged only when the section passes the check.
 */
async function correctSection(userId: string, target: CorrectionTarget, section: RoundSection, items: CorrectionItem[]): Promise<SectionOutcome> {
  const ownChapters = ownChaptersOf(target.references);
  const rawUnit = outlineUnits(target.rawContent, { ownChapters }).find((u) => u.id === section.id);
  if (!rawUnit || rawUnit.locked || rawUnit.title !== section.title) return { status: "failed", error: E.changed };

  const route = resolveRoute(EDIT_TASK);
  let edit: { id: string; coinCost: number | null };
  try {
    edit = await reserveAction(userId, ACTION, (tx, cost) =>
      tx.generation.create({
        data: {
          userId,
          projectId: target.projectId,
          task: EDIT_TASK,
          provider: route.provider,
          model: route.model,
          promptVersion: PROMPT_VERSION,
          status: "streaming",
          parentGenerationId: target.id,
          section: `${CORRECTION_SECTION_PREFIX}${section.id}`,
          instructions: items.map((i) => i.change).filter(Boolean).join("\n").slice(0, 2_000) || null,
          inputPaperIds: target.inputPaperIds,
          coinAction: ACTION,
          coinCost: cost,
        },
        select: { id: true, coinCost: true },
      }),
    );
  } catch (error) {
    return { status: "failed", error: error instanceof GateError ? error.message : publicErrorMessage(error) };
  }

  const usage: UsageRecord[] = [];
  const startedAt = Date.now();
  try {
    const refs = target.references as StoredRefs;
    const base: SourceOrder = refs?.sourceOrder ?? { paperIds: target.inputPaperIds, fileIds: [] };
    const reserve = await reservePapers(target.projectId, base.paperIds, usage);
    const reserveIds = reserve.map((p) => p.id);
    const order = withReserve(base, reserveIds);
    const chapter: ChapterPart = { id: section.id, number: null, title: rawUnit.title, heading: rawUnit.heading ?? "", text: rawUnit.text, body: rawUnit.text };
    const query = `${rawUnit.title} ${items.map((i) => i.change).join(" ")}`.slice(0, 1_000);
    const ctx = await rewriteContext(userId, order, refs?.entries ?? [], chapter, query, target.topic, usage, reserveIds);
    const brief = storedBrief(target.project);
    const instruction = sectionInstruction(rawUnit, items);

    let text = "";
    let report: CitationReport | null = null;
    let model = route.model;
    for (let attempt = 0; attempt < 2; attempt++) {
      const prompt = buildPrompt(EDIT_TASK, { context: ctx, topic: target.topic, brief, draft: rawUnit.text, instruction, report: target.rawContent });
      const messages = prompt.messages.map((m, i) => (attempt > 0 && i === prompt.messages.length - 1 ? { ...m, content: m.content + RETRY_NOTE } : m));
      const result = await generate({ task: EDIT_TASK, system: prompt.system, systemData: prompt.systemData, context: prompt.context, messages });
      usage.push({ task: EDIT_TASK, provider: result.provider, model: result.model, ...result.usage });
      model = result.model;
      text = normaliseRewrittenUnit(rawUnit, result.text);
      report = validateCitations(text, ctx, validationOptionsFor("it-report"));
      if (rewriteVerified(report)) break;
    }
    if (!report || !rewriteVerified(report)) throw new GenerationInputError(E.unverified);

    const display = toDisplayContent(text, report);
    const costUsd = roundUsd(usage.reduce((sum, u) => sum + usageCost(u), 0));
    const totals = usage.reduce(
      (t, u) => ({ input: t.input + u.inputTokens, output: t.output + u.outputTokens, read: t.read + u.cacheReadTokens, write: t.write + u.cacheWriteTokens }),
      { input: 0, output: 0, read: 0, write: 0 },
    );
    const allowed = new Set(order.paperIds);
    const added = citedReserve(report, reserveIds, order, ctx.papers);
    const before = await spliceSection(target.id, section, text, display, ownChapters, added, async (tx, previous) => {
      await tx.generation.update({
        where: { id: edit.id },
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
          .map((r) => ({ generationId: edit.id, paperId: r.paperId!, chunkId: r.chunkId, page: r.page, marker: r.marker, valid: r.valid })),
      });
      await tx.usageEvent.createMany({ data: usage.map((u) => usageRow(u, userId, edit.id)) });
    });

    const coins = edit.coinCost ?? 0;
    try {
      await chargeAction(userId, ACTION, { generationId: edit.id, apiCostUsd: costUsd, coins });
    } catch (error) {
      console.error(JSON.stringify({ event: "billing.charge_failed", generationId: edit.id, error: error instanceof Error ? error.name : "UnknownError" }));
    }
    return { status: "done", before, after: display, coins, generationId: edit.id };
  } catch (error) {
    const message = publicErrorMessage(error);
    if (!(error instanceof GenerationInputError)) {
      console.error(JSON.stringify({ event: "corrections.section_failed", generationId: edit.id, error: error instanceof Error ? error.name : "UnknownError" }));
    }
    await db
      .$transaction([
        db.generation.update({
          where: { id: edit.id },
          data: { status: "failed", error: message, latencyMs: Date.now() - startedAt, costEstimateUsd: roundUsd(usage.reduce((sum, u) => sum + usageCost(u), 0)).toFixed(6) },
        }),
        db.usageEvent.createMany({ data: usage.map((u) => usageRow(u, userId, edit.id)) }),
      ])
      .catch(() => {});
    return { status: "failed", error: message, generationId: edit.id };
  }
}

/**
 * Puts the rewritten section into the document's raw and display text with optimistic concurrency (two
 * sections finishing together never overwrite each other), then runs `extra` in the same transaction.
 * Returns the display text the section had before.
 */
async function spliceSection(
  outputId: string,
  section: RoundSection,
  raw: string,
  display: string,
  ownChapters: string[] | undefined,
  added: { sourceOrder: SourceOrder; entries: StoredReference[] } | undefined,
  extra: (tx: Prisma.TransactionClient, previous: { content: string; rawContent: string }) => Promise<void>,
): Promise<string> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await db.generation.findUniqueOrThrow({ where: { id: outputId }, select: { content: true, rawContent: true, references: true, updatedAt: true } });
    const content = current.content ?? "";
    const rawContent = current.rawContent ?? "";
    const shown = outlineUnits(content, { ownChapters }).find((u) => u.id === section.id);
    const written = outlineUnits(rawContent, { ownChapters }).find((u) => u.id === section.id);
    if (!shown || !written || shown.title !== section.title || written.title !== section.title) throw new GenerationInputError(E.changed);
    const nextContent = replaceUnit(content, section.id, display);
    const nextRaw = replaceUnit(rawContent, section.id, raw);
    if (nextContent == null || nextRaw == null) throw new GenerationInputError(E.changed);
    const refs = (current.references as StoredRefs) ?? {};
    const references = { ...refs, entries: refreshCitedFlags(withAddedEntries(refs.entries ?? [], added?.entries ?? []), nextContent) };
    if (added) references.sourceOrder = added.sourceOrder;
    const done = await db.$transaction(async (tx) => {
      const updated = await tx.generation.updateMany({
        where: { id: outputId, updatedAt: current.updatedAt },
        data: { content: nextContent, rawContent: nextRaw, references: references as object },
      });
      if (updated.count !== 1) return false;
      await extra(tx, { content: shown.text, rawContent: written.text });
      return true;
    });
    if (done) return shown.text;
  }
  throw new GenerationInputError(E.busy);
}

/** Finished documents in a project that can be corrected, newest first. */
export async function correctableOutputs(userId: string, projectId: string) {
  const rows = await db.generation.findMany({
    where: { userId, projectId, task: { in: [...CORRECTABLE_TASKS] }, status: { in: ["complete", "flagged"] }, parentGenerationId: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, task: true, question: true, title: true, createdAt: true, content: true, references: true },
    take: 50,
  });
  const fullDocs = await db.fullDocument.findMany({
    where: { userId, outputId: { in: rows.filter((r) => r.task === FULL_DOCUMENT_TASK).map((r) => r.id) } },
    select: { id: true, outputId: true, status: true, coinAction: true },
  });
  const docByOutput = new Map(fullDocs.map((d) => [d.outputId, d]));
  return rows.flatMap((r) => {
    const doc = docByOutput.get(r.id);
    if (r.task === FULL_DOCUMENT_TASK && (!doc || doc.status === "preview")) return [];
    const units = outlineUnits(r.content ?? "", { ownChapters: ownChaptersOf(r.references) });
    if (!units.some((u) => !u.locked)) return [];
    const title = doc ? FULL_DOCUMENT_COPY.listTitle(documentNounFor(doc.coinAction as FullDocumentAction)) : r.title || OUTPUT_COPY.titles[outputKindOf(r.task)];
    return [{ id: r.id, title, createdAt: r.createdAt, sections: units.filter((u) => !u.locked).length, href: correctionsHref(projectId, r.id) }];
  });
}

/** The document page a corrected output is read on (a full document has its own page). */
export async function documentPageHref(userId: string, projectId: string, outputId: string, task: string): Promise<string> {
  if (task === FULL_DOCUMENT_TASK) {
    const doc = await db.fullDocument.findFirst({ where: { userId, outputId }, select: { id: true } });
    if (doc) return `/projects/${projectId}/documents/${doc.id}`;
  }
  return `/projects/${projectId}/outputs/${outputId}`;
}

/** Section choices for the "Choose section" tab. */
export function sectionChoices(target: CorrectionTarget) {
  return target.units.map((u) => ({ id: u.id, label: unitLabel(u), part: u.part, locked: u.locked }));
}
