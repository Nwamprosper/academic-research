import "server-only";
import { z } from "zod";
import { getPlanConfig } from "@/lib/billing/config";
import { ANALYSIS_COPY } from "@/lib/copy/analysis";
import { db } from "@/lib/db";
import type { PrintFigure } from "@/lib/export/html";
import { takeRateHit } from "@/lib/security/rate-limit";
import { deleteBlobs, readBlob, writeTextBlob } from "@/lib/uploads/blob";
import { decodeText } from "@/lib/uploads/magic";
import type { Prisma } from "@/generated/prisma/client";
import { CHART_SIZE, renderChart, type ChartData } from "./charts";
import { COLUMN_TYPES, isMissing, profileColumns, type DatasetColumn } from "./columns";
import { CHART_ID_RE, resultsMarkdown } from "./report";
import { AnalysisSpecError, analysisRequestSchema, ENGINE_VERSION, runAnalyses, type AnalysisOutput } from "./run";
import { parseDelimited, parseXlsx, type Sheet } from "./table";

const E = ANALYSIS_COPY.errors;
const DATA_KINDS = ["csv", "xlsx"];
/** Stored rows are read back up to this size. */
const MAX_DATA_BYTES = 64 * 1024 * 1024;
export const PREVIEW_ROWS = 50;

export class AnalysisError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "AnalysisError";
  }
}

export function datasetPath(userId: string, projectId: string, datasetId: string): string {
  return `datasets/${userId}/${projectId}/${datasetId}.json`;
}

/** Results analysis is a paid feature (the "results" document kind). */
export async function analysisAllowed(userId: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true } });
  if (!user) return false;
  return (await getPlanConfig(user.plan)).documentKinds.includes("results");
}

async function requireAllowed(userId: string) {
  if (!(await analysisAllowed(userId))) throw new AnalysisError(ANALYSIS_COPY.locked, 403);
}

async function pace(userId: string) {
  if (!(await takeRateHit("analysis", userId))) throw new AnalysisError(E.tooFast, 429);
}

export type DatasetSummary = {
  id: string;
  fileId: string;
  name: string;
  sheet: string;
  rowCount: number;
  confirmed: boolean;
  truncated: boolean;
};

export type DataFileItem = { id: string; name: string; kind: string; datasets: DatasetSummary[] };

const SUMMARY_SELECT = { id: true, fileId: true, name: true, sheet: true, rowCount: true, confirmed: true, truncated: true } satisfies Prisma.DatasetSelect;

/** The project's ready CSV and Excel files, with any datasets already read from them. */
export async function listDataFiles(userId: string, projectId: string): Promise<DataFileItem[]> {
  const files = await db.projectFile.findMany({
    where: { userId, projectId, status: "ready", kind: { in: DATA_KINDS }, role: { not: "figure" } },
    orderBy: { createdAt: "desc" },
    select: { id: true, originalName: true, kind: true, datasets: { select: SUMMARY_SELECT, orderBy: { createdAt: "asc" } } },
  });
  return files.map((f) => ({ id: f.id, name: f.originalName, kind: f.kind, datasets: f.datasets }));
}

async function readSheets(kind: string, bytes: Uint8Array): Promise<Sheet[]> {
  try {
    if (kind === "xlsx") return await parseXlsx(bytes);
    const text = decodeText(bytes);
    if (text == null) throw new AnalysisError(E.unreadable);
    const table = parseDelimited(text);
    return table.headers.length && table.rows.length ? [{ name: "", table }] : [];
  } catch (error) {
    if (error instanceof AnalysisError) throw error;
    throw new AnalysisError(E.unreadable);
  }
}

/** Reads a ready CSV or Excel file into datasets (one per sheet); returns the existing ones when already read. */
export async function openDataFile(userId: string, fileId: string): Promise<DatasetSummary[]> {
  await requireAllowed(userId);
  const file = await db.projectFile.findFirst({
    where: { id: fileId, userId },
    select: { id: true, projectId: true, kind: true, status: true, blobPath: true, bytes: true, originalName: true, datasets: { select: SUMMARY_SELECT } },
  });
  if (!file) throw new AnalysisError(E.notFound, 404);
  if (!DATA_KINDS.includes(file.kind)) throw new AnalysisError(E.notData);
  if (file.status !== "ready") throw new AnalysisError(E.notReady);
  if (file.datasets.length) return file.datasets;
  await pace(userId);

  const bytes = await readBlob(file.blobPath, file.bytes + 1).catch(() => null);
  if (!bytes) throw new AnalysisError(E.unreadable);
  const sheets = await readSheets(file.kind, bytes);
  if (!sheets.length) throw new AnalysisError(E.empty);

  const created: DatasetSummary[] = [];
  for (const sheet of sheets) {
    const id = await db.dataset
      .create({
        data: {
          userId,
          projectId: file.projectId,
          fileId: file.id,
          sheet: sheet.name,
          name: sheet.name ? `${file.originalName}: ${sheet.name}` : file.originalName,
          rowCount: sheet.table.rows.length,
          columns: profileColumns(sheet.table) as unknown as Prisma.InputJsonValue,
          dataPath: "",
          truncated: sheet.table.truncated,
        },
        select: { id: true },
      })
      .catch(() => null);
    // A parallel request created this sheet's dataset first.
    if (!id) continue;
    const path = datasetPath(userId, file.projectId, id.id);
    await writeTextBlob(path, JSON.stringify(sheet.table.rows));
    created.push(await db.dataset.update({ where: { id: id.id }, data: { dataPath: path }, select: SUMMARY_SELECT }));
  }
  return created.length ? created : db.dataset.findMany({ where: { fileId: file.id, userId }, select: SUMMARY_SELECT });
}

type DatasetRow = { id: string; userId: string; projectId: string; name: string; rowCount: number; columns: unknown; dataPath: string; confirmed: boolean; truncated: boolean; sheet: string; fileId: string };

async function ownDataset(userId: string, datasetId: string): Promise<DatasetRow> {
  const row = await db.dataset.findFirst({ where: { id: datasetId, userId } });
  if (!row || !row.dataPath) throw new AnalysisError(E.notFound, 404);
  return row;
}

export async function loadRows(dataset: { dataPath: string }): Promise<(string | null)[][]> {
  const bytes = await readBlob(dataset.dataPath, MAX_DATA_BYTES).catch(() => null);
  if (!bytes) throw new AnalysisError(E.unreadable);
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(parsed)) throw new AnalysisError(E.unreadable);
  return parsed as (string | null)[][];
}

export const columnsOf = (dataset: { columns: unknown }) => dataset.columns as DatasetColumn[];

export type DatasetView = DatasetSummary & { columns: DatasetColumn[]; preview: (string | null)[][] };

export async function datasetView(userId: string, datasetId: string): Promise<DatasetView> {
  const dataset = await ownDataset(userId, datasetId);
  const rows = await loadRows(dataset);
  return {
    id: dataset.id,
    fileId: dataset.fileId,
    name: dataset.name,
    sheet: dataset.sheet,
    rowCount: dataset.rowCount,
    confirmed: dataset.confirmed,
    truncated: dataset.truncated,
    columns: columnsOf(dataset),
    preview: rows.slice(0, PREVIEW_ROWS),
  };
}

const columnEditSchema = z.object({
  index: z.number().int().min(0).max(999),
  type: z.enum(COLUMN_TYPES),
  valueLabels: z.record(z.string().max(40), z.string().min(1).max(80)).refine((v) => Object.keys(v).length <= 50),
  missingCodes: z.array(z.string().min(1).max(40)).max(10),
});
export const columnEditsSchema = z.array(columnEditSchema).max(200);

/** Saves the student's column types, value labels and missing codes, and marks the dataset confirmed. */
export async function confirmColumns(userId: string, datasetId: string, edits: unknown): Promise<DatasetColumn[]> {
  await requireAllowed(userId);
  const parsed = columnEditsSchema.safeParse(edits);
  if (!parsed.success) throw new AnalysisError(E.invalid);
  const dataset = await ownDataset(userId, datasetId);
  const rows = await loadRows(dataset);
  const byIndex = new Map(parsed.data.map((e) => [e.index, e]));
  const columns = columnsOf(dataset).map((c): DatasetColumn => {
    const edit = byIndex.get(c.index);
    if (!edit) return c;
    const missingCodes = [...new Set(edit.missingCodes.map((m) => m.trim()).filter(Boolean))];
    const present = rows.map((r) => r[c.index]).filter((v): v is string => !isMissing(v, missingCodes));
    return {
      ...c,
      type: edit.type,
      valueLabels: Object.fromEntries(Object.entries(edit.valueLabels).map(([k, v]) => [k.trim(), v.trim()]).filter(([k, v]) => k && v)),
      missingCodes,
      missing: rows.length - present.length,
      distinct: new Set(present).size,
    };
  });
  await db.dataset.update({ where: { id: dataset.id }, data: { columns: columns as unknown as Prisma.InputJsonValue, confirmed: true } });
  return columns;
}

export type RunView = { id: string; datasetId: string; datasetName: string; createdAt: string; markdown: string; output: AnalysisOutput };

/** Computes the requested statistics on a confirmed dataset and stores the request with the results. */
export async function computeAnalysis(userId: string, datasetId: string, request: unknown): Promise<RunView> {
  await requireAllowed(userId);
  const parsed = analysisRequestSchema.safeParse(request);
  if (!parsed.success) throw new AnalysisError(E.invalid);
  const dataset = await ownDataset(userId, datasetId);
  if (!dataset.confirmed) throw new AnalysisError(E.notConfirmed);
  await pace(userId);
  const rows = await loadRows(dataset);
  let output: AnalysisOutput;
  try {
    output = runAnalyses(rows, columnsOf(dataset), parsed.data);
  } catch (error) {
    if (error instanceof AnalysisSpecError) throw new AnalysisError(error.message);
    console.error(JSON.stringify({ event: "analysis.failed", datasetId, error: error instanceof Error ? error.name : "UnknownError" }));
    throw new AnalysisError(E.failed, 500);
  }
  const run = await db.analysisRun.create({
    data: {
      userId,
      projectId: dataset.projectId,
      datasetId: dataset.id,
      request: parsed.data as unknown as Prisma.InputJsonValue,
      result: output as unknown as Prisma.InputJsonValue,
      engine: ENGINE_VERSION,
    },
    select: { id: true, createdAt: true },
  });
  return { id: run.id, datasetId: dataset.id, datasetName: dataset.name, createdAt: run.createdAt.toISOString(), markdown: resultsMarkdown(output, run.id), output };
}

/** One stored run for its owner, with its Markdown. */
export async function analysisRunView(userId: string, runId: string): Promise<RunView | null> {
  const run = await db.analysisRun.findFirst({ where: { id: runId, userId }, include: { dataset: { select: { name: true } } } });
  if (!run) return null;
  const output = run.result as unknown as AnalysisOutput;
  return { id: run.id, datasetId: run.datasetId, datasetName: run.dataset.name, createdAt: run.createdAt.toISOString(), markdown: resultsMarkdown(output, run.id), output };
}

export async function recentRuns(userId: string, projectId: string, take = 5): Promise<{ id: string; datasetName: string; createdAt: string; tests: number }[]> {
  const runs = await db.analysisRun.findMany({
    where: { userId, projectId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, createdAt: true, request: true, dataset: { select: { name: true } } },
  });
  return runs.map((r) => ({
    id: r.id,
    datasetName: r.dataset.name,
    createdAt: r.createdAt.toISOString(),
    tests: ((r.request as { analyses?: unknown[] } | null)?.analyses ?? []).length,
  }));
}

// --- Charts as figures ---

async function chartsById(userId: string, ids: string[]): Promise<Map<string, ChartData & { id: string }>> {
  const wanted = ids.map((id) => ({ id, m: CHART_ID_RE.exec(id) })).filter((x): x is { id: string; m: RegExpExecArray } => x.m !== null);
  const out = new Map<string, ChartData & { id: string }>();
  if (!wanted.length) return out;
  const runs = await db.analysisRun.findMany({ where: { id: { in: [...new Set(wanted.map((w) => w.m[1]))] }, userId }, select: { id: true, result: true } });
  const byRun = new Map(runs.map((r) => [r.id, r.result as unknown as AnalysisOutput]));
  for (const { id, m } of wanted) {
    const chart = byRun.get(m[1])?.blocks[Number(m[2])]?.charts[Number(m[3])];
    if (chart) out.set(id, { ...chart, id });
  }
  return out;
}

const CHART_TOKEN_RE = /\[\[figure:(ch_[A-Za-z0-9_-]{1,37})\]\]/g;

export function chartIdsIn(markdown: string | null | undefined): string[] {
  return markdown ? [...new Set([...markdown.matchAll(CHART_TOKEN_RE)].map((m) => m[1]))] : [];
}

/** Charts placed in a text, for the screen (the SVG as an image source). */
export async function chartViews(userId: string, markdown: string | null | undefined) {
  const charts = await chartsById(userId, chartIdsIn(markdown));
  return [...charts.values()].map((c) => ({
    id: c.id,
    caption: c.title,
    credit: null,
    hasImage: true,
    src: `data:image/svg+xml;base64,${Buffer.from(renderChart(c)).toString("base64")}`,
  }));
}

/** Charts placed in a text, for PDF and Word: the SVG, with a PNG fallback for older Word versions. */
export async function printCharts(userId: string, markdown: string): Promise<PrintFigure[]> {
  const charts = await chartsById(userId, chartIdsIn(markdown));
  if (!charts.size) return [];
  const sharp = (await import("sharp")).default;
  return Promise.all(
    [...charts.values()].map(async (c): Promise<PrintFigure> => {
      const svg = renderChart(c);
      const fallback = await sharp(Buffer.from(svg), { density: 144 }).png().toBuffer().catch(() => null);
      return {
        id: c.id,
        caption: c.title,
        credit: null,
        hasImage: true,
        image: { data: new TextEncoder().encode(svg), mediaType: "image/svg+xml", width: CHART_SIZE.width, height: CHART_SIZE.height, fallback: fallback ? new Uint8Array(fallback) : undefined },
      };
    }),
  );
}

/** Stored rows of datasets read from these files (deleted with the files). */
export async function datasetPathsForFiles(fileIds: string[]): Promise<string[]> {
  if (!fileIds.length) return [];
  const rows = await db.dataset.findMany({ where: { fileId: { in: fileIds } }, select: { dataPath: true } });
  return rows.map((r) => r.dataPath).filter(Boolean);
}

export async function deleteDatasetBlobs(fileIds: string[], context: Record<string, unknown>): Promise<void> {
  const paths = await datasetPathsForFiles(fileIds);
  if (paths.length) await deleteBlobs(paths, context);
}
