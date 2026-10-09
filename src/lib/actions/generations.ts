"use server";

import { revalidatePath } from "next/cache";
import { GateError } from "@/lib/billing/errors";
import type { ReasonCode, WalletSummary } from "@/lib/billing/types";
import { publicErrorMessage } from "@/lib/generation/config";
import { createGeneration } from "@/lib/generation/pipeline";
import { ANALYSIS_KINDS, type OutputKind, type SummaryFormat } from "@/lib/generation/types";
import { isSlideStyle, type SlideStyle } from "@/lib/presentation/schema";
import { requireUser } from "@/lib/session";

const KINDS: OutputKind[] = ["lit-review", "background", "summary", "qa", "it-report", "presentation", "results", "discussion"];
const FORMATS: SummaryFormat[] = ["basic", "detailed", "academic"];
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export type StartResult =
  | { ok: true; outputId: string }
  | { ok: false; message: string; reason?: ReasonCode; wallet?: WalletSummary };

/**
 * Checks the request, the plan and the coins, and creates a pending output; the output page then
 * streams it from the matching route handler. Problems come back as formal messages for the
 * next-step bar, with a reason code when the plan or coins blocked the request.
 */
export async function startGenerationAction(
  projectId: string,
  kind: OutputKind,
  options: { format?: SummaryFormat; question?: string; instructions?: string; slideStyle?: SlideStyle; analysisRunId?: string; followUpOf?: string } = {},
): Promise<StartResult> {
  const user = await requireUser();
  if (
    !KINDS.includes(kind) ||
    (options.format && !FORMATS.includes(options.format)) ||
    (options.slideStyle !== undefined && !isSlideStyle(options.slideStyle)) ||
    (ANALYSIS_KINDS.has(kind) && !(typeof options.analysisRunId === "string" && ID_RE.test(options.analysisRunId))) ||
    (options.followUpOf !== undefined && (kind !== "qa" || typeof options.followUpOf !== "string" || !ID_RE.test(options.followUpOf)))
  ) {
    return { ok: false, message: publicErrorMessage(new Error("invalid")) };
  }
  try {
    const outputId = await createGeneration({
      userId: user.id,
      projectId,
      kind,
      format: options.format,
      question: typeof options.question === "string" ? options.question : undefined,
      instructions: typeof options.instructions === "string" ? options.instructions : undefined,
      slideStyle: options.slideStyle,
      analysisRunId: ANALYSIS_KINDS.has(kind) ? options.analysisRunId : undefined,
      followUpOf: kind === "qa" ? options.followUpOf : undefined,
    });
    revalidatePath(`/projects/${projectId}`);
    return { ok: true, outputId };
  } catch (error) {
    if (error instanceof GateError) {
      return { ok: false, message: error.message, reason: error.reason, wallet: error.wallet ?? undefined };
    }
    return { ok: false, message: publicErrorMessage(error) };
  }
}
