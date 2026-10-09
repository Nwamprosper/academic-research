import { z } from "zod";
import { boxSummary, histogramBins, samplePoints, type BoxSummary, type ChartData } from "./charts";
import { CATEGORY_TYPES, categoryOrder, categoryValues, NUMERIC_TYPES, numericValues, type DatasetColumn } from "./columns";
import {
  anova,
  chiSquareGoodnessOfFit,
  chiSquareIndependence,
  clean,
  correlation,
  describe,
  frequencies,
  independentT,
  oneSampleT,
  pairedT,
  regression,
  type Anova,
  type ChiSquareFit,
  type ChiSquareIndependence,
  type Correlation,
  type Descriptives,
  type Frequencies,
  type IndependentT,
  type OneSampleT,
  type PairedT,
  type Regression,
} from "./stats";

/** Bumped when a computation changes, so stored results show which engine produced them. */
export const ENGINE_VERSION = "analysis-1";
export const MAX_ANALYSES = 12;
export const MAX_VARIABLES = 8;

const col = z.number().int().min(0).max(999);

export const analysisSpecSchema = z.discriminatedUnion("test", [
  z.object({ test: z.literal("descriptives"), variables: z.array(col).min(1).max(MAX_VARIABLES) }),
  z.object({ test: z.literal("frequencies"), variables: z.array(col).min(1).max(MAX_VARIABLES) }),
  z.object({ test: z.literal("crosstab"), row: col, column: col }),
  z.object({ test: z.literal("correlation"), variables: z.array(col).min(2).max(MAX_VARIABLES), method: z.enum(["pearson", "spearman"]) }),
  z.object({ test: z.literal("t-one"), variable: col, testValue: z.number().finite() }),
  z.object({ test: z.literal("t-independent"), variable: col, group: col, groups: z.tuple([z.string().min(1).max(200), z.string().min(1).max(200)]), equalVariances: z.boolean().default(false) }),
  z.object({ test: z.literal("t-paired"), first: col, second: col }),
  z.object({ test: z.literal("chi-fit"), variable: col }),
  z.object({ test: z.literal("anova"), variable: col, group: col }),
  z.object({ test: z.literal("regression"), predictor: col, outcome: col }),
]);
export type AnalysisSpec = z.infer<typeof analysisSpecSchema>;
export type TestKind = AnalysisSpec["test"];

export const analysisRequestSchema = z.object({
  analyses: z.array(analysisSpecSchema).min(1).max(MAX_ANALYSES),
  alpha: z.union([z.literal(0.05), z.literal(0.01), z.literal(0.1)]).default(0.05),
});
export type AnalysisRequest = z.infer<typeof analysisRequestSchema>;

type ChartSpec = ChartData;

const histogramOf = (title: string, xLabel: string, values: number[]): ChartData => ({ type: "histogram", title, xLabel, bins: histogramBins(values) });
const boxOf = (title: string, yLabel: string, groups: { label: string; values: number[] }[]): ChartData => ({
  type: "box",
  title,
  yLabel,
  groups: groups.map((g) => boxSummary(g.label, g.values)).filter((g): g is BoxSummary => g !== null),
});

export type BlockResult =
  | { test: "descriptives"; rows: { variable: string; result: Descriptives }[] }
  | { test: "frequencies"; tables: { variable: string; result: Frequencies }[] }
  | { test: "crosstab"; row: string; column: string; result: ChiSquareIndependence }
  | { test: "correlation"; method: "pearson" | "spearman"; pairs: { a: string; b: string; result: Correlation }[] }
  | { test: "t-one"; variable: string; result: OneSampleT }
  | { test: "t-independent"; variable: string; group: string; result: IndependentT }
  | { test: "t-paired"; first: string; second: string; result: PairedT }
  | { test: "chi-fit"; variable: string; result: ChiSquareFit }
  | { test: "anova"; variable: string; group: string; result: Anova }
  | { test: "regression"; predictor: string; outcome: string; result: Regression };

export type AnalysisBlock = {
  spec: AnalysisSpec;
  title: string;
  result: BlockResult | null;
  /** Why nothing could be computed (too few values, wrong column type). */
  error: string | null;
  /** Assumption checks and cautions, in plain words. */
  warnings: string[];
  charts: ChartSpec[];
};

export type AnalysisOutput = { engine: string; alpha: number; n: number; blocks: AnalysisBlock[] };

export class AnalysisSpecError extends Error {}

const W = {
  notNumeric: (name: string) => `${name} is not a numeric column.`,
  notCategory: (name: string) => `${name} is not a grouping (categorical) column.`,
  tooFew: "There are not enough complete values for this test.",
  smallN: (n: number) => `The sample is small (n = ${n}); results should be read with caution.`,
  smallGroup: (label: string, n: number) => `The group "${label}" has only ${n} cases.`,
  nonNormal: (name: string) => `${name} departs from a normal distribution (Shapiro–Wilk p < .05).`,
  unequalVar: "Levene's test suggests unequal variances; the Welch version is reported.",
  unequalVarAnova: "Levene's test suggests unequal variances; treat the F test with caution.",
  lowExpected: (pct: number) => `${pct.toFixed(0)}% of cells have expected counts below 5; the chi-square result may be unreliable.`,
  fisher: "For this 2 × 2 table, Fisher's exact test is also reported.",
  outliers: (name: string, n: number) => `${name} has ${n} possible outlier${n === 1 ? "" : "s"} (beyond 1.5 × IQR).`,
  largeResiduals: (n: number) => `${n} case${n === 1 ? " has a" : "s have"} a large residual (more than 3 standard errors).`,
  residualsNonNormal: "The residuals depart from a normal distribution (Shapiro–Wilk p < .05).",
  correlational: "These results show association, not cause and effect.",
};

type Ctx = { rows: (string | null)[][]; columns: DatasetColumn[]; alpha: number };

function column(ctx: Ctx, index: number): DatasetColumn {
  const c = ctx.columns.find((x) => x.index === index);
  if (!c) throw new AnalysisSpecError("Unknown column.");
  return c;
}

function numeric(ctx: Ctx, index: number): DatasetColumn {
  const c = column(ctx, index);
  if (!NUMERIC_TYPES.has(c.type)) throw new AnalysisSpecError(W.notNumeric(c.name));
  return c;
}

function category(ctx: Ctx, index: number): DatasetColumn {
  const c = column(ctx, index);
  if (!CATEGORY_TYPES.has(c.type)) throw new AnalysisSpecError(W.notCategory(c.name));
  return c;
}

const nums = (ctx: Ctx, c: DatasetColumn) => numericValues(ctx.rows, c);
const cats = (ctx: Ctx, c: DatasetColumn) => categoryValues(ctx.rows, c);

function titleOf(spec: AnalysisSpec, ctx: Ctx): string {
  const name = (i: number) => column(ctx, i).name;
  switch (spec.test) {
    case "descriptives":
      return `Descriptive statistics: ${spec.variables.map(name).join(", ")}`;
    case "frequencies":
      return `Frequencies: ${spec.variables.map(name).join(", ")}`;
    case "crosstab":
      return `${name(spec.row)} by ${name(spec.column)}`;
    case "correlation":
      return `${spec.method === "pearson" ? "Pearson" : "Spearman"} correlation: ${spec.variables.map(name).join(", ")}`;
    case "t-one":
      return `One-sample t-test: ${name(spec.variable)} against ${spec.testValue}`;
    case "t-independent":
      return `Independent-samples t-test: ${name(spec.variable)} by ${name(spec.group)}`;
    case "t-paired":
      return `Paired-samples t-test: ${name(spec.first)} and ${name(spec.second)}`;
    case "chi-fit":
      return `Chi-square goodness of fit: ${name(spec.variable)}`;
    case "anova":
      return `One-way ANOVA: ${name(spec.variable)} by ${name(spec.group)}`;
    case "regression":
      return `Simple linear regression: ${name(spec.outcome)} on ${name(spec.predictor)}`;
  }
}

function runOne(spec: AnalysisSpec, ctx: Ctx): Omit<AnalysisBlock, "spec" | "title"> {
  const warnings: string[] = [];
  const charts: ChartSpec[] = [];
  const significantNormality = (r: { normality: { p: number } | null }) => r.normality !== null && r.normality.p < 0.05;
  const empty = { result: null, error: W.tooFew, warnings, charts };

  switch (spec.test) {
    case "descriptives": {
      const rows: { variable: string; result: Descriptives }[] = [];
      for (const i of spec.variables) {
        const c = numeric(ctx, i);
        const values = nums(ctx, c);
        const result = describe(values);
        if (!result) continue;
        rows.push({ variable: c.name, result });
        if (result.outliers) warnings.push(W.outliers(c.name, result.outliers));
        if (significantNormality(result)) warnings.push(W.nonNormal(c.name));
        if (charts.length < 3) charts.push(histogramOf(`Distribution of ${c.name}`, c.name, clean(values)));
      }
      if (!rows.length) return empty;
      if (rows.length > 1) {
        charts.push(
          boxOf(
            `Box plot: ${rows.map((r) => r.variable).join(", ")}`,
            "Value",
            spec.variables.map((i) => numeric(ctx, i)).map((c) => ({ label: c.name, values: clean(nums(ctx, c)) })),
          ),
        );
      }
      return { result: { test: "descriptives", rows }, error: null, warnings, charts };
    }
    case "frequencies": {
      const tables: { variable: string; result: Frequencies }[] = [];
      for (const i of spec.variables) {
        const c = category(ctx, i);
        const result = frequencies(cats(ctx, c), categoryOrder(c));
        if (!result.n) continue;
        tables.push({ variable: c.name, result });
        charts.push({
          type: "bar",
          title: `${c.name}`,
          xLabel: c.name,
          categories: result.rows.map((r) => r.value),
          series: [{ name: "Count", values: result.rows.map((r) => r.count) }],
        });
      }
      if (!tables.length) return empty;
      return { result: { test: "frequencies", tables }, error: null, warnings, charts };
    }
    case "crosstab": {
      const a = category(ctx, spec.row);
      const b = category(ctx, spec.column);
      const result = chiSquareIndependence(cats(ctx, a), cats(ctx, b));
      if (!result) return empty;
      if (result.lowExpectedPercent > 20) warnings.push(W.lowExpected(result.lowExpectedPercent));
      if (result.fisherP !== null) warnings.push(W.fisher);
      warnings.push(W.correlational);
      charts.push({
        type: "bar",
        title: `${a.name} by ${b.name}`,
        xLabel: a.name,
        categories: result.table.rows,
        series: result.table.columns.map((name, j) => ({ name, values: result.table.observed.map((r) => r[j]) })),
      });
      return { result: { test: "crosstab", row: a.name, column: b.name, result }, error: null, warnings, charts };
    }
    case "correlation": {
      const columns = spec.variables.map((i) => numeric(ctx, i));
      const pairs: { a: string; b: string; result: Correlation }[] = [];
      for (let i = 0; i < columns.length; i++) {
        for (let j = i + 1; j < columns.length; j++) {
          const result = correlation(nums(ctx, columns[i]), nums(ctx, columns[j]), spec.method);
          if (result) pairs.push({ a: columns[i].name, b: columns[j].name, result });
        }
      }
      if (!pairs.length) return empty;
      const n = Math.min(...pairs.map((p) => p.result.n));
      if (n < 30) warnings.push(W.smallN(n));
      warnings.push(W.correlational);
      if (columns.length === 2) {
        const [x, y] = [nums(ctx, columns[0]), nums(ctx, columns[1])];
        charts.push({ type: "scatter", title: `${columns[1].name} against ${columns[0].name}`, xLabel: columns[0].name, yLabel: columns[1].name, points: samplePoints(pointsOf(x, y)) });
      }
      return { result: { test: "correlation", method: spec.method, pairs }, error: null, warnings, charts };
    }
    case "t-one": {
      const c = numeric(ctx, spec.variable);
      const values = nums(ctx, c);
      const result = oneSampleT(values, spec.testValue);
      if (!result) return empty;
      if (result.n < 30) warnings.push(W.smallN(result.n));
      const d = describe(values);
      if (d && result.n < 50 && significantNormality(d)) warnings.push(W.nonNormal(c.name));
      charts.push(histogramOf(`Distribution of ${c.name}`, c.name, clean(values)));
      return { result: { test: "t-one", variable: c.name, result }, error: null, warnings, charts };
    }
    case "t-independent": {
      const c = numeric(ctx, spec.variable);
      const g = category(ctx, spec.group);
      const values = nums(ctx, c);
      const groups = cats(ctx, g);
      const result = independentT(values, groups, spec.groups, spec.equalVariances);
      if (!result) return empty;
      for (const s of result.groups) if (s.n < 15) warnings.push(W.smallGroup(s.label, s.n));
      if (result.levene && result.levene.p < 0.05 && !spec.equalVariances) warnings.push(W.unequalVar);
      const split = spec.groups.map((label) => ({ label, values: values.filter((v, i): v is number => typeof v === "number" && groups[i] === label) }));
      for (const s of split) {
        const d = describe(s.values);
        if (d && s.values.length < 50 && significantNormality(d)) warnings.push(W.nonNormal(`${c.name} in "${s.label}"`));
      }
      charts.push(boxOf(`${c.name} by ${g.name}`, c.name, split));
      return { result: { test: "t-independent", variable: c.name, group: g.name, result }, error: null, warnings, charts };
    }
    case "t-paired": {
      const a = numeric(ctx, spec.first);
      const b = numeric(ctx, spec.second);
      const [x, y] = [nums(ctx, a), nums(ctx, b)];
      const result = pairedT(x, y);
      if (!result) return empty;
      if (result.n < 30) warnings.push(W.smallN(result.n));
      const diffs = pointsOf(x, y).map(([u, v]) => u - v);
      const d = describe(diffs);
      if (d && result.n < 50 && significantNormality(d)) warnings.push(W.nonNormal("The paired differences"));
      const pts = pointsOf(x, y);
      charts.push(boxOf(`${a.name} and ${b.name}`, "Value", [{ label: a.name, values: pts.map((p) => p[0]) }, { label: b.name, values: pts.map((p) => p[1]) }]));
      return { result: { test: "t-paired", first: a.name, second: b.name, result }, error: null, warnings, charts };
    }
    case "chi-fit": {
      const c = category(ctx, spec.variable);
      const result = chiSquareGoodnessOfFit(cats(ctx, c));
      if (!result) return empty;
      if (result.lowExpectedCells) warnings.push(W.lowExpected((result.lowExpectedCells / result.categories.length) * 100));
      charts.push({ type: "bar", title: c.name, xLabel: c.name, categories: result.categories, series: [{ name: "Observed", values: result.observed }, { name: "Expected", values: result.expected }] });
      return { result: { test: "chi-fit", variable: c.name, result }, error: null, warnings, charts };
    }
    case "anova": {
      const c = numeric(ctx, spec.variable);
      const g = category(ctx, spec.group);
      const values = nums(ctx, c);
      const groups = cats(ctx, g);
      const result = anova(values, groups);
      if (!result) return empty;
      for (const s of result.groups) if (s.n < 10) warnings.push(W.smallGroup(s.label, s.n));
      if (result.levene && result.levene.p < 0.05) warnings.push(W.unequalVarAnova);
      charts.push(
        boxOf(
          `${c.name} by ${g.name}`,
          c.name,
          result.groups.map((s) => ({ label: s.label, values: values.filter((v, i): v is number => typeof v === "number" && groups[i] === s.label) })),
        ),
      );
      return { result: { test: "anova", variable: c.name, group: g.name, result }, error: null, warnings, charts };
    }
    case "regression": {
      const x = numeric(ctx, spec.predictor);
      const y = numeric(ctx, spec.outcome);
      const [xv, yv] = [nums(ctx, x), nums(ctx, y)];
      const result = regression(xv, yv);
      if (!result) return empty;
      if (result.n < 30) warnings.push(W.smallN(result.n));
      if (result.residualNormality && result.residualNormality.p < 0.05) warnings.push(W.residualsNonNormal);
      if (result.largeResiduals) warnings.push(W.largeResiduals(result.largeResiduals));
      warnings.push(W.correlational);
      charts.push({
        type: "scatter",
        title: `${y.name} against ${x.name}`,
        xLabel: x.name,
        yLabel: y.name,
        points: samplePoints(pointsOf(xv, yv)),
        line: { intercept: result.intercept.estimate, slope: result.slope.estimate },
      });
      return { result: { test: "regression", predictor: x.name, outcome: y.name, result }, error: null, warnings, charts };
    }
  }
}

function pointsOf(x: (number | null | undefined)[], y: (number | null | undefined)[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const a = x[i];
    const b = y[i];
    if (typeof a === "number" && typeof b === "number" && Number.isFinite(a) && Number.isFinite(b)) out.push([a, b]);
  }
  return out;
}

/** Runs every requested analysis; a request naming a wrong column type throws `AnalysisSpecError`. */
export function runAnalyses(rows: (string | null)[][], columns: DatasetColumn[], request: AnalysisRequest): AnalysisOutput {
  const ctx: Ctx = { rows, columns, alpha: request.alpha };
  const blocks = request.analyses.map((spec): AnalysisBlock => {
    const title = titleOf(spec, ctx);
    return { spec, title, ...runOne(spec, ctx) };
  });
  return { engine: ENGINE_VERSION, alpha: request.alpha, n: rows.length, blocks };
}
