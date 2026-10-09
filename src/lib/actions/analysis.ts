"use server";

import { revalidatePath } from "next/cache";
import type { DatasetColumn } from "@/lib/analysis/columns";
import {
  AnalysisError,
  analysisRunView,
  chartViews,
  computeAnalysis,
  confirmColumns,
  datasetView,
  openDataFile,
  type DatasetSummary,
  type DatasetView,
} from "@/lib/analysis/service";
import { GateError } from "@/lib/billing/errors";
import type { ReasonCode, WalletSummary } from "@/lib/billing/types";
import type { ScreenFigure } from "@/components/output-document";
import { ANALYSIS_COPY } from "@/lib/copy/analysis";
import { publicErrorMessage } from "@/lib/generation/config";
import { createGeneration } from "@/lib/generation/pipeline";
import { requireUser } from "@/lib/session";

type Fail = { ok: false; message: string; reason?: ReasonCode; wallet?: WalletSummary };

function fail(error: unknown, event: string): Fail {
  if (error instanceof AnalysisError) return { ok: false, message: error.message };
  console.error(JSON.stringify({ event, error: error instanceof Error ? error.name : "UnknownError" }));
  return { ok: false, message: ANALYSIS_COPY.errors.failed };
}

const id = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);

export async function openDataFileAction(fileId: string): Promise<{ ok: true; datasets: DatasetSummary[] } | Fail> {
  const user = await requireUser();
  if (!id(fileId)) return { ok: false, message: ANALYSIS_COPY.errors.notFound };
  try {
    return { ok: true, datasets: await openDataFile(user.id, fileId) };
  } catch (error) {
    return fail(error, "analysis.open_failed");
  }
}

export async function datasetViewAction(datasetId: string): Promise<{ ok: true; dataset: DatasetView } | Fail> {
  const user = await requireUser();
  if (!id(datasetId)) return { ok: false, message: ANALYSIS_COPY.errors.notFound };
  try {
    return { ok: true, dataset: await datasetView(user.id, datasetId) };
  } catch (error) {
    return fail(error, "analysis.view_failed");
  }
}

export async function confirmColumnsAction(datasetId: string, edits: unknown): Promise<{ ok: true; columns: DatasetColumn[] } | Fail> {
  const user = await requireUser();
  if (!id(datasetId)) return { ok: false, message: ANALYSIS_COPY.errors.notFound };
  try {
    return { ok: true, columns: await confirmColumns(user.id, datasetId, edits) };
  } catch (error) {
    return fail(error, "analysis.columns_failed");
  }
}

export type RunResult = { id: string; datasetName: string; createdAt: string; markdown: string; figures: ScreenFigure[] };

async function withFigures(userId: string, run: { id: string; datasetName: string; createdAt: string; markdown: string }): Promise<RunResult> {
  return { id: run.id, datasetName: run.datasetName, createdAt: run.createdAt, markdown: run.markdown, figures: await chartViews(userId, run.markdown) };
}

export async function computeAnalysisAction(datasetId: string, request: unknown): Promise<{ ok: true; run: RunResult } | Fail> {
  const user = await requireUser();
  if (!id(datasetId)) return { ok: false, message: ANALYSIS_COPY.errors.notFound };
  try {
    return { ok: true, run: await withFigures(user.id, await computeAnalysis(user.id, datasetId, request)) };
  } catch (error) {
    return fail(error, "analysis.compute_failed");
  }
}

export async function analysisRunAction(runId: string): Promise<{ ok: true; run: RunResult } | Fail> {
  const user = await requireUser();
  const run = id(runId) ? await analysisRunView(user.id, runId) : null;
  if (!run) return { ok: false, message: ANALYSIS_COPY.errors.runNotFound };
  return { ok: true, run: await withFigures(user.id, run) };
}

/**
 * Creates the coin-held results write-up, or the discussion of the findings against the selected papers;
 * the output page then streams it.
 */
export async function startResultsAction(
  projectId: string,
  runId: string,
  kind: "results" | "discussion" = "results",
): Promise<{ ok: true; outputId: string } | Fail> {
  const user = await requireUser();
  if (!id(projectId) || !id(runId)) return { ok: false, message: ANALYSIS_COPY.errors.runNotFound };
  if (kind !== "results" && kind !== "discussion") return { ok: false, message: ANALYSIS_COPY.errors.invalid };
  try {
    const outputId = await createGeneration({ userId: user.id, projectId, kind, analysisRunId: runId });
    revalidatePath(`/projects/${projectId}`);
    return { ok: true, outputId };
  } catch (error) {
    if (error instanceof GateError) return { ok: false, message: error.message, reason: error.reason, wallet: error.wallet ?? undefined };
    return { ok: false, message: publicErrorMessage(error) };
  }
}
