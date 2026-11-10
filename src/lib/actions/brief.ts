"use server";

import { resolveRoute, TASK_ROUTES } from "@/lib/ai/models";
import { PROMPT_VERSION } from "@/lib/ai/prompts";
import { estimateCostUsd, roundUsd } from "@/lib/billing/cost";
import { GateError } from "@/lib/billing/errors";
import { chargeAction, reserveAction } from "@/lib/billing/gate";
import type { ReasonCode, WalletSummary } from "@/lib/billing/types";
import { BRIEF_TASK, extractBrief } from "@/lib/brief/extract";
import {
  briefConflicts,
  MAX_BRIEF_TEXT,
  maxLengthOf,
  mergeBriefs,
  MIN_BRIEF_TEXT,
  normaliseBrief,
  SEPARATE_FIELDS,
  WIZARD_FIELDS,
  storedBrief,
  validateBrief,
  type Brief,
  type BriefConflict,
  type BriefField,
  type BriefWarning,
} from "@/lib/brief/schema";
import { BRIEF_COPY } from "@/lib/copy/brief";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { resolveProjectType } from "@/lib/work-types";

export type AnalyseBriefResult =
  | {
      ok: true;
      /** Read values merged over the saved brief, ready for the confirmation card. */
      proposed: Brief;
      warnings: BriefWarning[];
      conflicts: BriefConflict[];
      wallet?: WalletSummary;
    }
  | {
      ok: false;
      message: string;
      reason?: ReasonCode;
      wallet?: WalletSummary;
      /** Open the structured form instead (reading is unavailable or failed); no coins were used. */
      fallback?: boolean;
    };

async function ownedProject(projectId: unknown, userId: string) {
  if (typeof projectId !== "string" || !projectId || projectId.length > 64) return null;
  return db.project.findFirst({
    where: { id: projectId, userId },
    select: { id: true, briefJson: true, briefConfirmedAt: true, projectType: true },
  });
}

/**
 * Reads the user's description into project details (2 coins, charged only when reading succeeds).
 * Nothing is saved as confirmed here: the user checks every field on the confirmation card first.
 */
export async function analyseBriefAction(projectId: string, text: string): Promise<AnalyseBriefResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: BRIEF_COPY.notFound };
  const project = await ownedProject(projectId, user.id);
  if (!project) return { ok: false, message: BRIEF_COPY.notFound };

  const description = typeof text === "string" ? text.trim() : "";
  if (description.length < MIN_BRIEF_TEXT) return { ok: false, message: BRIEF_COPY.tooShort };
  if (description.length > MAX_BRIEF_TEXT) return { ok: false, message: BRIEF_COPY.tooLong(MAX_BRIEF_TEXT) };

  // The reservation row holds the coins while reading, so two concurrent requests cannot both pass
  // the balance check; it is never shown as an output (see HIDDEN_TASKS).
  const route = resolveRoute(BRIEF_TASK);
  let reservation: { id: string; coinCost: number | null };
  try {
    reservation = await reserveAction(user.id, "brief", (tx, cost) =>
      tx.generation.create({
        data: {
          userId: user.id,
          projectId: project.id,
          task: BRIEF_TASK,
          provider: route.provider,
          model: route.model,
          promptVersion: PROMPT_VERSION,
          status: "validating",
          inputPaperIds: [],
          coinAction: "brief",
          coinCost: cost,
        },
        select: { id: true, coinCost: true },
      }),
    );
  } catch (error) {
    if (error instanceof GateError) return { ok: false, message: error.message, reason: error.reason, wallet: error.wallet ?? undefined };
    throw error;
  }
  const release = (status: "complete" | "failed") =>
    db.generation.updateMany({ where: { id: reservation.id, status: "validating" }, data: { status } }).catch(() => {});

  let result: Awaited<ReturnType<typeof extractBrief>>;
  try {
    await db.project.update({ where: { id: project.id }, data: { briefRaw: description } });
    result = await extractBrief(description);
  } catch (error) {
    await release("failed");
    throw error;
  }
  if (!result.ok) {
    await release("failed");
    return {
      ok: false,
      fallback: true,
      message: result.reason === "unavailable" ? BRIEF_COPY.unavailable : BRIEF_COPY.unreadable,
    };
  }

  const costUsd = roundUsd(estimateCostUsd(TASK_ROUTES[BRIEF_TASK].tier, result.usage));
  let wallet: WalletSummary | undefined;
  try {
    const usage = await db.usageEvent.create({
      data: {
        userId: user.id,
        task: "brief",
        provider: result.provider,
        model: result.model,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cacheReadTokens: result.usage.cacheReadTokens,
        costUsd: costUsd.toFixed(6),
        generationId: reservation.id,
      },
      select: { id: true },
    });
    wallet = await chargeAction(user.id, "brief", {
      generationId: reservation.id,
      usageEventId: usage.id,
      apiCostUsd: costUsd,
      coins: reservation.coinCost ?? undefined,
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "billing.charge_failed", action: "brief", error: error instanceof Error ? error.name : "UnknownError" }));
  } finally {
    await release("complete");
  }

  const current = storedBrief(project);
  return {
    ok: true,
    proposed: mergeBriefs(current, result.brief),
    warnings: result.warnings,
    conflicts: briefConflicts(current, result.brief),
    wallet,
  };
}

export type SaveBriefResult =
  | { ok: true; brief: Brief; warnings: BriefWarning[] }
  | { ok: false; message: string; errors?: Partial<Record<BriefField, string>> };

/** Saves confirmed details (free: manual edits never cost coins). */
export async function saveBriefAction(projectId: string, input: unknown): Promise<SaveBriefResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: BRIEF_COPY.notFound };
  const project = await ownedProject(projectId, user.id);
  if (!project) return { ok: false, message: BRIEF_COPY.notFound };

  const fields = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  // Fields saved elsewhere (the description of the work, the training answers, the wizard step) are kept as they are.
  const stored = normaliseBrief(project.briefJson);
  const kept = Object.fromEntries([...SEPARATE_FIELDS].map((f) => [f, stored[f]]));
  const checked = validateBrief({ ...fields, ...kept });
  if (!checked.ok) return { ok: false, message: BRIEF_COPY.saveFailed, errors: checked.errors };

  const projectType = resolveProjectType(project.projectType, checked.brief.project_type);
  const brief = { ...checked.brief, project_type: projectType };
  await db.project.updateMany({
    where: { id: project.id, userId: user.id },
    data: {
      briefJson: brief,
      briefConfirmedAt: new Date(),
      projectType,
      citationStyle: brief.citation_style || "apa",
    },
  });
  return { ok: true, brief, warnings: checked.warnings };
}

/**
 * Saves some of the wizard's fields at once and leaves the rest of the brief alone, so each step can be
 * saved on its own (free). The brief counts as confirmed, so a report can be written as soon as the student
 * reaches the last step.
 */
export async function saveWizardAction(projectId: string, patch: unknown): Promise<SaveBriefResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: BRIEF_COPY.notFound };
  const project = await ownedProject(projectId, user.id);
  if (!project) return { ok: false, message: BRIEF_COPY.notFound };

  const source = patch && typeof patch === "object" && !Array.isArray(patch) ? (patch as Record<string, unknown>) : {};
  const stored = normaliseBrief(project.briefJson);
  const merged: Record<string, unknown> = { ...stored };
  for (const field of WIZARD_FIELDS) if (field in source) merged[field] = source[field];
  merged.project_type = "it-report";
  const checked = validateBrief(merged);
  if (!checked.ok) return { ok: false, message: BRIEF_COPY.saveFailed, errors: checked.errors };
  const brief = checked.brief;
  await db.project.updateMany({
    where: { id: project.id, userId: user.id },
    data: { briefJson: brief, briefConfirmedAt: new Date(), projectType: "it-report", citationStyle: brief.citation_style || "apa" },
  });
  return { ok: true, brief, warnings: checked.warnings };
}

export type SaveOwnWorkResult = { ok: true; text: string } | { ok: false; message: string };

/** Saves "Describe your work" on its own; the other details and their confirmation stay as they are. */
export async function saveOwnWorkAction(projectId: string, text: unknown): Promise<SaveOwnWorkResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: BRIEF_COPY.notFound };
  const project = await ownedProject(projectId, user.id);
  if (!project) return { ok: false, message: BRIEF_COPY.notFound };
  if (typeof text !== "string" || text.length > maxLengthOf("own_work")) return { ok: false, message: BRIEF_COPY.warnings.tooLong };

  const saved = normaliseBrief({ ...normaliseBrief(project.briefJson), own_work: text });
  await db.project.updateMany({ where: { id: project.id, userId: user.id }, data: { briefJson: saved } });
  return { ok: true, text: saved.own_work };
}
