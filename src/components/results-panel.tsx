"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import {
  analysisRunAction,
  computeAnalysisAction,
  confirmColumnsAction,
  datasetViewAction,
  openDataFileAction,
  startResultsAction,
  type RunResult,
} from "@/lib/actions/analysis";
import { CATEGORY_TYPES, COLUMN_TYPES, NUMERIC_TYPES, type ColumnType, type DatasetColumn } from "@/lib/analysis/columns";
import { MAX_ANALYSES, type AnalysisSpec, type TestKind } from "@/lib/analysis/run";
import type { DatasetSummary, DatasetView } from "@/lib/analysis/service";
import { opensUpgradeScreen } from "@/lib/billing/locks";
import type { ActionPrice } from "@/lib/billing/types";
import { ANALYSIS_COPY } from "@/lib/copy/analysis";
import { BarChartIcon, CoinIcon, XIcon } from "./icons";
import { OutputDocument } from "./output-document";
import type { ProjectUploads } from "./project-files";
import { Badge, Button, cx, Input, Textarea } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

const C = ANALYSIS_COPY;
const TESTS = Object.keys(C.tests) as TestKind[];
const SELECT = "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15";

/** Server data for the results panel (Student and Pro). */
export type ResultsConfig = {
  price: ActionPrice;
  /** Discussion of findings against the selected papers. */
  discussPrice: ActionPrice;
  recent: { id: string; datasetName: string; createdAt: string; tests: number }[];
};

type Draft = {
  test: TestKind;
  variables: number[];
  variable: number | null;
  group: number | null;
  groups: [string, string];
  row: number | null;
  column: number | null;
  method: "pearson" | "spearman";
  testValue: string;
  equalVariances: boolean;
  first: number | null;
  second: number | null;
  predictor: number | null;
  outcome: number | null;
};

const EMPTY: Draft = {
  test: "descriptives",
  variables: [],
  variable: null,
  group: null,
  groups: ["", ""],
  row: null,
  column: null,
  method: "pearson",
  testValue: "0",
  equalVariances: false,
  first: null,
  second: null,
  predictor: null,
  outcome: null,
};

export function toSpec(d: Draft): AnalysisSpec | null {
  const set = (v: number | null): v is number => v !== null;
  switch (d.test) {
    case "descriptives":
    case "frequencies":
      return d.variables.length ? { test: d.test, variables: d.variables } : null;
    case "correlation":
      return d.variables.length >= 2 ? { test: "correlation", variables: d.variables, method: d.method } : null;
    case "crosstab":
      return set(d.row) && set(d.column) && d.row !== d.column ? { test: "crosstab", row: d.row, column: d.column } : null;
    case "t-one": {
      const value = Number(d.testValue);
      return set(d.variable) && d.testValue.trim() !== "" && Number.isFinite(value) ? { test: "t-one", variable: d.variable, testValue: value } : null;
    }
    case "t-independent":
      return set(d.variable) && set(d.group) && d.groups[0] && d.groups[1] && d.groups[0] !== d.groups[1]
        ? { test: "t-independent", variable: d.variable, group: d.group, groups: d.groups, equalVariances: d.equalVariances }
        : null;
    case "t-paired":
      return set(d.first) && set(d.second) && d.first !== d.second ? { test: "t-paired", first: d.first, second: d.second } : null;
    case "chi-fit":
      return set(d.variable) ? { test: "chi-fit", variable: d.variable } : null;
    case "anova":
      return set(d.variable) && set(d.group) ? { test: "anova", variable: d.variable, group: d.group } : null;
    case "regression":
      return set(d.predictor) && set(d.outcome) && d.predictor !== d.outcome ? { test: "regression", predictor: d.predictor, outcome: d.outcome } : null;
  }
}

/** The labels a grouping column takes (value labels when set, otherwise the values seen). */
export function groupOptions(column: DatasetColumn | undefined): string[] {
  if (!column) return [];
  const labels = Object.values(column.valueLabels);
  return labels.length ? labels : column.examples;
}

export function parseLabels(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*([^=:]+?)\s*[=:]\s*(.+?)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const labelsText = (labels: Record<string, string>) =>
  Object.entries(labels)
    .map(([k, v]) => `${k} = ${v}`)
    .join("\n");

export function ResultsPanel({ projectId, uploads, config, className }: { projectId: string; uploads: ProjectUploads; config: ResultsConfig; className?: string }) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const titleId = useId();
  const files = uploads.files.filter((f) => f.status === "ready" && (f.kind === "csv" || f.kind === "xlsx") && f.role !== "figure");
  const [fileId, setFileId] = useState<string>("");
  const [sheets, setSheets] = useState<DatasetSummary[]>([]);
  const [dataset, setDataset] = useState<DatasetView | null>(null);
  const [columns, setColumns] = useState<DatasetColumn[]>([]);
  const [dirty, setDirty] = useState(false);
  const [specs, setSpecs] = useState<AnalysisSpec[]>([]);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [alpha, setAlpha] = useState<0.05 | 0.01 | 0.1>(0.05);
  const [run, setRun] = useState<RunResult | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  const selectedFile = fileId || files[0]?.id || "";
  const byIndex = useMemo(() => new Map(columns.map((c) => [c.index, c])), [columns]);
  const numeric = columns.filter((c) => NUMERIC_TYPES.has(c.type));
  const categorical = columns.filter((c) => CATEGORY_TYPES.has(c.type));
  const name = (i: number) => byIndex.get(i)?.name ?? "";

  function act<T>(label: string, work: () => Promise<T>) {
    setMessage(null);
    setBusy(label);
    startTransition(async () => {
      try {
        await work();
      } catch {
        setMessage({ text: C.errors.failed, error: true });
      } finally {
        setBusy(null);
      }
    });
  }

  function showDataset(id: string) {
    act("view", async () => {
      const result = await datasetViewAction(id);
      if (!result.ok) return setMessage({ text: result.message, error: true });
      setDataset(result.dataset);
      setColumns(result.dataset.columns);
      setDirty(!result.dataset.confirmed);
      setSpecs([]);
      setRun(null);
    });
  }

  function openFile() {
    act("open", async () => {
      const result = await openDataFileAction(selectedFile);
      if (!result.ok) {
        setMessage({ text: result.message, error: true });
        if (result.reason && opensUpgradeScreen(result.reason)) openUpgrade({ reason: result.reason });
        return;
      }
      setSheets(result.datasets);
      if (result.datasets[0]) {
        const view = await datasetViewAction(result.datasets[0].id);
        if (!view.ok) return setMessage({ text: view.message, error: true });
        setDataset(view.dataset);
        setColumns(view.dataset.columns);
        setDirty(!view.dataset.confirmed);
        setSpecs([]);
        setRun(null);
      }
    });
  }

  function editColumn(index: number, change: Partial<DatasetColumn>) {
    setColumns((list) => list.map((c) => (c.index === index ? { ...c, ...change } : c)));
    setDirty(true);
  }

  function saveColumns() {
    if (!dataset) return;
    act("columns", async () => {
      const result = await confirmColumnsAction(
        dataset.id,
        columns.map((c) => ({ index: c.index, type: c.type, valueLabels: c.valueLabels, missingCodes: c.missingCodes })),
      );
      if (!result.ok) return setMessage({ text: result.message, error: true });
      setColumns(result.columns);
      setDataset({ ...dataset, confirmed: true, columns: result.columns });
      setDirty(false);
      setMessage({ text: C.columnsSaved, error: false });
    });
  }

  function addSpec() {
    const spec = toSpec(draft);
    if (!spec || specs.length >= MAX_ANALYSES) return;
    setSpecs((list) => [...list, spec]);
    setDraft({ ...EMPTY, test: draft.test });
  }

  function compute() {
    if (!dataset) return;
    act("run", async () => {
      const result = await computeAnalysisAction(dataset.id, { analyses: specs, alpha });
      if (!result.ok) return setMessage({ text: result.message, error: true });
      setRun(result.run);
    });
  }

  function openRun(id: string) {
    act("earlier", async () => {
      const result = await analysisRunAction(id);
      if (!result.ok) return setMessage({ text: result.message, error: true });
      setRun(result.run);
    });
  }

  function writeUp(kind: "results" | "discussion") {
    if (!run) return;
    const blocked = (kind === "discussion" ? config.discussPrice : config.price).blocked;
    if (blocked) {
      setMessage({ text: blocked.message, error: true });
      if (opensUpgradeScreen(blocked.reason)) openUpgrade({ reason: blocked.reason });
      return;
    }
    act(kind === "discussion" ? "discuss" : "write", async () => {
      const result = await startResultsAction(projectId, run.id, kind);
      if (!result.ok) {
        setMessage({ text: result.message, error: true });
        if (result.reason && opensUpgradeScreen(result.reason)) openUpgrade({ reason: result.reason });
        return;
      }
      router.push(`/projects/${projectId}/outputs/${result.outputId}`);
    });
  }

  const specLabel = (s: AnalysisSpec) => {
    switch (s.test) {
      case "descriptives":
      case "frequencies":
      case "correlation":
        return `${C.tests[s.test]}: ${s.variables.map(name).join(", ")}`;
      case "crosstab":
        return `${C.tests[s.test]}: ${name(s.row)} × ${name(s.column)}`;
      case "t-one":
        return `${C.tests[s.test]}: ${name(s.variable)} (${s.testValue})`;
      case "t-independent":
        return `${C.tests[s.test]}: ${name(s.variable)} by ${name(s.group)} (${s.groups.join(", ")})`;
      case "t-paired":
        return `${C.tests[s.test]}: ${name(s.first)}, ${name(s.second)}`;
      case "chi-fit":
        return `${C.tests[s.test]}: ${name(s.variable)}`;
      case "anova":
        return `${C.tests[s.test]}: ${name(s.variable)} by ${name(s.group)}`;
      case "regression":
        return `${C.tests[s.test]}: ${name(s.outcome)} on ${name(s.predictor)}`;
    }
  };

  return (
    <section aria-labelledby={titleId} className={className}>
      <div className="flex min-w-0 max-w-2xl items-start gap-2.5">
        <BarChartIcon className="mt-0.5 size-4 shrink-0 text-accent" />
        <div className="min-w-0">
          <h3 id={titleId} className="text-sm font-semibold text-ink">
            {C.title}
          </h3>
          <p className="text-xs text-muted">{C.intro}</p>
        </div>
      </div>

      {files.length === 0 ? (
        <p className="mt-3 text-xs text-faint">{C.noFiles}</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 sm:max-w-sm">
            <label htmlFor={`${titleId}-file`} className="block text-xs font-semibold text-ink">
              {C.chooseFile}
            </label>
            <select id={`${titleId}-file`} value={selectedFile} onChange={(e) => setFileId(e.target.value)} className={SELECT}>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <Button size="sm" variant="secondary" onClick={openFile} disabled={pending || !selectedFile}>
            {busy === "open" ? C.opening : C.open}
          </Button>
          {sheets.length > 1 && (
            <div className="min-w-0 sm:w-48">
              <label htmlFor={`${titleId}-sheet`} className="block text-xs font-semibold text-ink">
                {C.sheet}
              </label>
              <select id={`${titleId}-sheet`} value={dataset?.id ?? ""} onChange={(e) => showDataset(e.target.value)} className={SELECT}>
                {sheets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sheet || s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {config.recent.length > 0 && !dataset && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-ink">{C.earlier}</p>
          <ul className="mt-1 flex flex-wrap gap-2">
            {config.recent.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => openRun(r.id)} className="rounded-full border border-line px-3 py-1 text-xs text-muted hover:border-accent hover:text-ink">
                  {r.datasetName} · {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {dataset && (
        <div className="mt-4 space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-ink">{dataset.name}</p>
              <Badge tone="neutral">{C.rows(dataset.rowCount)}</Badge>
            </div>
            {dataset.truncated && <p className="mt-1 text-xs text-paywall">{C.truncated}</p>}
          </div>

          <ColumnEditor columns={columns} onEdit={editColumn} />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={saveColumns} disabled={pending || (!dirty && dataset.confirmed)}>
              {busy === "columns" ? C.savingColumns : C.saveColumns}
            </Button>
            <p className="text-xs text-faint">{C.columnsHint}</p>
          </div>

          <details className="rounded-xl border border-line">
            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-ink">{C.previewTitle}</summary>
            <div className="max-h-72 overflow-auto">
              <table className="min-w-full text-xs">
                <thead className="sticky top-0 bg-sunken">
                  <tr>
                    {dataset.columns.map((c) => (
                      <th key={c.index} className="whitespace-nowrap px-2 py-1 text-left font-semibold text-ink">
                        {c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dataset.preview.slice(0, 20).map((row, r) => (
                    <tr key={r} className="border-t border-line">
                      {dataset.columns.map((c) => (
                        <td key={c.index} className="whitespace-nowrap px-2 py-1 text-muted">
                          {row[c.index] ?? ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          {dataset.confirmed && !dirty ? (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-ink">{C.testsTitle}</p>
                <p className="text-xs text-faint">{C.testsHint}</p>
              </div>
              <TestBuilder draft={draft} setDraft={setDraft} numeric={numeric} categorical={categorical} byIndex={byIndex} />
              <Button size="sm" variant="secondary" onClick={addSpec} disabled={!toSpec(draft) || specs.length >= MAX_ANALYSES}>
                {C.addTest}
              </Button>
              {specs.length > 0 && (
                <ul className="space-y-1.5">
                  {specs.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 rounded-lg bg-sunken/60 px-3 py-1.5 text-xs text-ink">
                      <span className="min-w-0 flex-1">{specLabel(s)}</span>
                      <button type="button" aria-label={C.removeTest} onClick={() => setSpecs((list) => list.filter((_, j) => j !== i))} className="text-faint hover:text-danger">
                        <XIcon className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-40">
                  <label htmlFor={`${titleId}-alpha`} className="block text-xs font-semibold text-ink">
                    {C.alpha}
                  </label>
                  <select id={`${titleId}-alpha`} value={alpha} onChange={(e) => setAlpha(Number(e.target.value) as 0.05 | 0.01 | 0.1)} className={SELECT}>
                    <option value={0.05}>.05</option>
                    <option value={0.01}>.01</option>
                    <option value={0.1}>.10</option>
                  </select>
                </div>
                <Button size="sm" onClick={compute} disabled={pending || specs.length === 0}>
                  {busy === "run" ? C.running : C.run}
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted">{C.needConfirm}</p>
          )}
        </div>
      )}

      {message && (
        <p role={message.error ? "alert" : "status"} className={cx("mt-3 text-xs", message.error ? "text-danger" : "text-muted")}>
          {message.text}
        </p>
      )}

      {run && (
        <div className="mt-5 space-y-3 rounded-2xl border border-line bg-surface p-3 sm:p-4">
          <p className="text-sm font-semibold text-ink">
            {C.resultsTitle} <span className="font-normal text-faint">· {run.datasetName}</span>
          </p>
          <div className="overflow-x-auto">
            <OutputDocument markdown={run.markdown} references={[]} figures={run.figures} />
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
            <Button size="sm" onClick={() => writeUp("results")} disabled={pending}>
              {busy === "write" ? C.writing : C.write}
              <span className="inline-flex items-center gap-1 tabular-nums opacity-80">
                <CoinIcon className="size-3.5" />
                {config.price.coins.toLocaleString("en-GB")}
              </span>
            </Button>
            <p className="max-w-xl text-xs text-faint">{C.writeHint}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" onClick={() => writeUp("discussion")} disabled={pending}>
              {busy === "discuss" ? C.writing : C.discuss}
              <span className="inline-flex items-center gap-1 tabular-nums opacity-80">
                <CoinIcon className="size-3.5" />
                {config.discussPrice.coins.toLocaleString("en-GB")}
              </span>
            </Button>
            <p className="max-w-xl text-xs text-faint">{C.discussHint}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function ColumnEditor({ columns, onEdit }: { columns: DatasetColumn[]; onEdit: (index: number, change: Partial<DatasetColumn>) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div>
      <p className="text-sm font-semibold text-ink">{C.columnsTitle}</p>
      <div className="mt-2 overflow-x-auto rounded-xl border border-line">
        <table className="min-w-full text-xs">
          <thead className="bg-sunken text-left">
            <tr>
              <th className="px-2 py-1.5 font-semibold text-ink">{C.column}</th>
              <th className="px-2 py-1.5 font-semibold text-ink">{C.type}</th>
              <th className="px-2 py-1.5 font-semibold text-ink">{C.missing}</th>
              <th className="px-2 py-1.5 font-semibold text-ink">{C.distinct}</th>
              <th className="px-2 py-1.5 font-semibold text-ink">{C.examples}</th>
              <th className="px-2 py-1.5" />
            </tr>
          </thead>
          <tbody>
            {columns.map((c) => (
              <ColumnRow key={c.index} column={c} open={open === c.index} onToggle={() => setOpen(open === c.index ? null : c.index)} onEdit={(change) => onEdit(c.index, change)} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ColumnRow({ column, open, onToggle, onEdit }: { column: DatasetColumn; open: boolean; onToggle: () => void; onEdit: (change: Partial<DatasetColumn>) => void }) {
  const [labels, setLabels] = useState(labelsText(column.valueLabels));
  const [codes, setCodes] = useState(column.missingCodes.join(", "));
  const id = useId();
  return (
    <>
      <tr className="border-t border-line align-top">
        <td className="max-w-48 truncate px-2 py-1.5 font-medium text-ink" title={column.name}>
          {column.name}
        </td>
        <td className="px-2 py-1">
          <select
            aria-label={`${C.type}: ${column.name}`}
            value={column.type}
            onChange={(e) => onEdit({ type: e.target.value as ColumnType })}
            className="h-8 rounded-md border border-line bg-surface px-2 text-xs text-ink focus:border-accent focus:outline-none"
          >
            {COLUMN_TYPES.map((t) => (
              <option key={t} value={t}>
                {C.types[t]}
              </option>
            ))}
          </select>
        </td>
        <td className="px-2 py-1.5 tabular-nums text-muted">{column.missing}</td>
        <td className="px-2 py-1.5 tabular-nums text-muted">{column.distinct}</td>
        <td className="max-w-56 truncate px-2 py-1.5 text-muted" title={column.examples.join(", ")}>
          {column.examples.join(", ")}
        </td>
        <td className="px-2 py-1">
          <button type="button" onClick={onToggle} aria-expanded={open} className="text-xs font-semibold text-accent hover:underline">
            {C.valueLabels}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="bg-sunken/40">
          <td colSpan={6} className="px-2 py-2">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-labels`} className="block text-xs font-semibold text-ink">
                  {C.valueLabels}
                </label>
                <Textarea
                  id={`${id}-labels`}
                  rows={3}
                  value={labels}
                  placeholder={C.valueLabelsHint}
                  onChange={(e) => {
                    setLabels(e.target.value);
                    onEdit({ valueLabels: parseLabels(e.target.value) });
                  }}
                  className="mt-1 text-xs"
                />
              </div>
              <div>
                <label htmlFor={`${id}-codes`} className="block text-xs font-semibold text-ink">
                  {C.missingCodes}
                </label>
                <Input
                  id={`${id}-codes`}
                  value={codes}
                  placeholder={C.missingCodesHint}
                  onChange={(e) => {
                    setCodes(e.target.value);
                    onEdit({ missingCodes: e.target.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10) });
                  }}
                  className="mt-1 text-xs"
                />
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function ColumnSelect({ label, value, options, onChange }: { label: string; value: number | null; options: DatasetColumn[]; onChange: (v: number | null) => void }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-xs font-semibold text-ink">
        {label}
      </label>
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} className={SELECT}>
        <option value="">—</option>
        {options.map((c) => (
          <option key={c.index} value={c.index}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function ColumnChecks({ label, value, options, onChange }: { label: string; value: number[]; options: DatasetColumn[]; onChange: (v: number[]) => void }) {
  return (
    <fieldset className="min-w-0 sm:col-span-2">
      <legend className="text-xs font-semibold text-ink">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {options.map((c) => (
          <label key={c.index} className="flex items-center gap-1.5 text-xs text-ink">
            <input
              type="checkbox"
              checked={value.includes(c.index)}
              onChange={(e) => onChange(e.target.checked ? [...value, c.index].slice(0, 8) : value.filter((v) => v !== c.index))}
              className="size-4 accent-accent"
            />
            {c.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TestBuilder({
  draft,
  setDraft,
  numeric,
  categorical,
  byIndex,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  numeric: DatasetColumn[];
  categorical: DatasetColumn[];
  byIndex: Map<number, DatasetColumn>;
}) {
  const id = useId();
  const F = C.fields;
  const set = (change: Partial<Draft>) => setDraft({ ...draft, ...change });
  const groups = groupOptions(draft.group === null ? undefined : byIndex.get(draft.group));
  return (
    <div className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
      <div className="sm:col-span-2 sm:max-w-sm">
        <label htmlFor={`${id}-test`} className="block text-xs font-semibold text-ink">
          {C.testsTitle}
        </label>
        <select id={`${id}-test`} value={draft.test} onChange={(e) => setDraft({ ...EMPTY, test: e.target.value as TestKind })} className={SELECT}>
          {TESTS.map((t) => (
            <option key={t} value={t}>
              {C.tests[t]}
            </option>
          ))}
        </select>
      </div>
      {(draft.test === "descriptives" || draft.test === "correlation") && (
        <ColumnChecks label={F.variables} value={draft.variables} options={numeric} onChange={(variables) => set({ variables })} />
      )}
      {draft.test === "frequencies" && <ColumnChecks label={F.variables} value={draft.variables} options={categorical} onChange={(variables) => set({ variables })} />}
      {draft.test === "correlation" && (
        <div>
          <label htmlFor={`${id}-method`} className="block text-xs font-semibold text-ink">
            {F.method}
          </label>
          <select id={`${id}-method`} value={draft.method} onChange={(e) => set({ method: e.target.value as "pearson" | "spearman" })} className={SELECT}>
            <option value="pearson">{F.pearson}</option>
            <option value="spearman">{F.spearman}</option>
          </select>
        </div>
      )}
      {draft.test === "crosstab" && (
        <>
          <ColumnSelect label={F.row} value={draft.row} options={categorical} onChange={(row) => set({ row })} />
          <ColumnSelect label={F.column} value={draft.column} options={categorical} onChange={(column) => set({ column })} />
        </>
      )}
      {(draft.test === "t-one" || draft.test === "t-independent" || draft.test === "anova") && (
        <ColumnSelect label={F.variable} value={draft.variable} options={numeric} onChange={(variable) => set({ variable })} />
      )}
      {draft.test === "chi-fit" && <ColumnSelect label={F.variable} value={draft.variable} options={categorical} onChange={(variable) => set({ variable })} />}
      {draft.test === "t-one" && (
        <div>
          <label htmlFor={`${id}-value`} className="block text-xs font-semibold text-ink">
            {F.testValue}
          </label>
          <Input id={`${id}-value`} inputMode="decimal" value={draft.testValue} onChange={(e) => set({ testValue: e.target.value })} className="mt-1" />
        </div>
      )}
      {(draft.test === "t-independent" || draft.test === "anova") && (
        <ColumnSelect label={F.group} value={draft.group} options={categorical} onChange={(group) => set({ group, groups: ["", ""] })} />
      )}
      {draft.test === "t-independent" && draft.group !== null && (
        <fieldset className="sm:col-span-2">
          <legend className="text-xs font-semibold text-ink">{F.groups}</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {[0, 1].map((k) => (
              <select
                key={k}
                aria-label={`${F.groups} ${k + 1}`}
                value={draft.groups[k]}
                onChange={(e) => set({ groups: (k === 0 ? [e.target.value, draft.groups[1]] : [draft.groups[0], e.target.value]) as [string, string] })}
                className={SELECT}
              >
                <option value="">—</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            ))}
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs text-ink">
            <input type="checkbox" checked={draft.equalVariances} onChange={(e) => set({ equalVariances: e.target.checked })} className="size-4 accent-accent" />
            {F.equalVariances}
          </label>
        </fieldset>
      )}
      {draft.test === "t-paired" && (
        <>
          <ColumnSelect label={F.first} value={draft.first} options={numeric} onChange={(first) => set({ first })} />
          <ColumnSelect label={F.second} value={draft.second} options={numeric} onChange={(second) => set({ second })} />
        </>
      )}
      {draft.test === "regression" && (
        <>
          <ColumnSelect label={F.predictor} value={draft.predictor} options={numeric} onChange={(predictor) => set({ predictor })} />
          <ColumnSelect label={F.outcome} value={draft.outcome} options={numeric} onChange={(outcome) => set({ outcome })} />
        </>
      )}
    </div>
  );
}
