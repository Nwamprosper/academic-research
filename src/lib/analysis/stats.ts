import {
  mean as ssMean,
  median as ssMedian,
  sampleKurtosis,
  sampleSkewness,
  sampleVariance,
} from "simple-statistics";
import {
  chiSquareUpper,
  fUpper,
  logGamma,
  normalCdf,
  normalQuantile,
  ptukey,
  qtukey,
  tQuantile,
  tTwoSided,
} from "./distributions";

// Pure statistics. Inputs may contain nulls (missing values); every function
// drops them itself and reports how many were dropped. Quartiles use the
// weighted-average definition (SPSS default, R type 6) so figures match what
// students see in SPSS.

export type Num = number | null | undefined;
export type Cat = string | null | undefined;

const isNum = (v: Num): v is number => typeof v === "number" && Number.isFinite(v);
const isCat = (v: Cat): v is string => typeof v === "string" && v.trim() !== "";

export const clean = (values: Num[]): number[] => values.filter(isNum);

export interface ShapiroWilk {
  w: number;
  p: number;
  n: number;
}

export interface Descriptives {
  n: number;
  missing: number;
  mean: number;
  median: number;
  mode: number[];
  sd: number | null;
  variance: number | null;
  se: number | null;
  min: number;
  max: number;
  range: number;
  q1: number;
  q3: number;
  iqr: number;
  skewness: number | null;
  kurtosis: number | null;
  normality: ShapiroWilk | null;
  outliers: number;
}

export function quantile6(sorted: number[], p: number): number {
  const n = sorted.length;
  if (n === 1) return sorted[0];
  const pos = p * (n + 1);
  if (pos <= 1) return sorted[0];
  if (pos >= n) return sorted[n - 1];
  const lo = Math.floor(pos);
  return sorted[lo - 1] + (pos - lo) * (sorted[lo] - sorted[lo - 1]);
}

export function describe(values: Num[]): Descriptives | null {
  const x = clean(values);
  if (x.length === 0) return null;
  const sorted = [...x].sort((a, b) => a - b);
  const n = x.length;
  const variance = n > 1 ? sampleVariance(x) : null;
  const sd = variance === null ? null : Math.sqrt(variance);
  const q1 = quantile6(sorted, 0.25);
  const q3 = quantile6(sorted, 0.75);
  const iqr = q3 - q1;
  const counts = new Map<number, number>();
  for (const v of x) counts.set(v, (counts.get(v) ?? 0) + 1);
  const top = Math.max(...counts.values());
  const mode = top > 1 ? [...counts].filter(([, c]) => c === top).map(([v]) => v).sort((a, b) => a - b) : [];
  return {
    n,
    missing: values.length - n,
    mean: ssMean(x),
    median: ssMedian(sorted),
    mode,
    sd,
    variance,
    se: sd === null ? null : sd / Math.sqrt(n),
    min: sorted[0],
    max: sorted[n - 1],
    range: sorted[n - 1] - sorted[0],
    q1,
    q3,
    iqr,
    skewness: n >= 3 && sd ? sampleSkewness(x) : null,
    kurtosis: n >= 4 && sd ? sampleKurtosis(x) : null,
    normality: shapiroWilk(x),
    outliers: x.filter((v) => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr).length,
  };
}

// --- Frequencies and cross-tabulation ---

export interface FrequencyRow {
  value: string;
  count: number;
  percent: number;
  validPercent: number;
  cumulativePercent: number;
}

export interface Frequencies {
  n: number;
  missing: number;
  rows: FrequencyRow[];
}

export function orderCategories(values: string[]): string[] {
  const unique = [...new Set(values)];
  const allNumeric = unique.every((v) => Number.isFinite(Number(v)));
  return allNumeric
    ? unique.sort((a, b) => Number(a) - Number(b))
    : unique.sort((a, b) => a.localeCompare(b, "en-GB"));
}

export function frequencies(values: Cat[], order?: string[]): Frequencies {
  const valid = values.filter(isCat).map((v) => v.trim());
  const total = values.length;
  const counts = new Map<string, number>();
  for (const v of valid) counts.set(v, (counts.get(v) ?? 0) + 1);
  const natural = orderCategories(valid);
  const keys = order ? [...order.filter((k) => counts.has(k)), ...natural.filter((k) => !order.includes(k))] : natural;
  let cumulative = 0;
  const rows = keys.map((value) => {
    const count = counts.get(value) ?? 0;
    const validPercent = (count / valid.length) * 100;
    cumulative += validPercent;
    return { value, count, percent: (count / total) * 100, validPercent, cumulativePercent: cumulative };
  });
  return { n: valid.length, missing: total - valid.length, rows };
}

export interface CrossTab {
  rows: string[];
  columns: string[];
  observed: number[][];
  expected: number[][];
  rowTotals: number[];
  columnTotals: number[];
  n: number;
  missing: number;
}

export function crossTab(a: Cat[], b: Cat[]): CrossTab {
  const pairs: [string, string][] = [];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (isCat(x) && isCat(y)) pairs.push([x.trim(), y.trim()]);
  }
  const rows = orderCategories(pairs.map((p) => p[0]));
  const columns = orderCategories(pairs.map((p) => p[1]));
  const observed = rows.map(() => columns.map(() => 0));
  for (const [x, y] of pairs) observed[rows.indexOf(x)][columns.indexOf(y)] += 1;
  const rowTotals = observed.map((r) => r.reduce((s, v) => s + v, 0));
  const columnTotals = columns.map((_, j) => observed.reduce((s, r) => s + r[j], 0));
  const n = pairs.length;
  const expected = rows.map((_, i) => columns.map((_, j) => (rowTotals[i] * columnTotals[j]) / n));
  return { rows, columns, observed, expected, rowTotals, columnTotals, n, missing: Math.max(a.length, b.length) - n };
}

// --- Chi-square ---

export interface ChiSquareIndependence {
  table: CrossTab;
  chiSquare: number;
  df: number;
  p: number;
  cramersV: number;
  lowExpectedCells: number;
  lowExpectedPercent: number;
  minExpected: number;
  fisherP: number | null;
}

export function chiSquareIndependence(a: Cat[], b: Cat[]): ChiSquareIndependence | null {
  const table = crossTab(a, b);
  const r = table.rows.length;
  const c = table.columns.length;
  if (r < 2 || c < 2 || table.n === 0) return null;
  let chi = 0;
  let low = 0;
  let minExpected = Infinity;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      const e = table.expected[i][j];
      chi += (table.observed[i][j] - e) ** 2 / e;
      if (e < 5) low += 1;
      minExpected = Math.min(minExpected, e);
    }
  }
  const df = (r - 1) * (c - 1);
  return {
    table,
    chiSquare: chi,
    df,
    p: chiSquareUpper(chi, df),
    cramersV: Math.sqrt(chi / (table.n * Math.min(r - 1, c - 1))),
    lowExpectedCells: low,
    lowExpectedPercent: (low / (r * c)) * 100,
    minExpected,
    fisherP: r === 2 && c === 2 ? fisherExact2x2(table.observed) : null,
  };
}

export interface ChiSquareFit {
  categories: string[];
  observed: number[];
  expected: number[];
  chiSquare: number;
  df: number;
  p: number;
  n: number;
  missing: number;
  lowExpectedCells: number;
}

/** Goodness of fit; equal proportions unless `proportions` (by category) is given. */
export function chiSquareGoodnessOfFit(values: Cat[], proportions?: Record<string, number>): ChiSquareFit | null {
  const freq = frequencies(values);
  const k = freq.rows.length;
  if (k < 2) return null;
  const categories = freq.rows.map((r) => r.value);
  const observed = freq.rows.map((r) => r.count);
  const weights = categories.map((c) => (proportions ? (proportions[c] ?? 0) : 1));
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  if (totalWeight <= 0 || weights.some((w) => w <= 0)) return null;
  const expected = weights.map((w) => (w / totalWeight) * freq.n);
  const chi = observed.reduce((s, o, i) => s + (o - expected[i]) ** 2 / expected[i], 0);
  return {
    categories,
    observed,
    expected,
    chiSquare: chi,
    df: k - 1,
    p: chiSquareUpper(chi, k - 1),
    n: freq.n,
    missing: freq.missing,
    lowExpectedCells: expected.filter((e) => e < 5).length,
  };
}

function logChoose(n: number, k: number): number {
  return logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
}

/** Two-sided Fisher's exact test for a 2×2 table (sum of tables no more likely than observed). */
export function fisherExact2x2(t: number[][]): number {
  const [[a, b], [c, d]] = t;
  const r1 = a + b;
  const c1 = a + c;
  const n = a + b + c + d;
  const prob = (x: number) => Math.exp(logChoose(c1, x) + logChoose(n - c1, r1 - x) - logChoose(n, r1));
  const observed = prob(a);
  let p = 0;
  for (let x = Math.max(0, r1 + c1 - n); x <= Math.min(r1, c1); x++) {
    const px = prob(x);
    if (px <= observed * (1 + 1e-7)) p += px;
  }
  return Math.min(1, p);
}

// --- Correlation ---

export interface Correlation {
  method: "pearson" | "spearman";
  n: number;
  missing: number;
  r: number;
  df: number;
  t: number;
  p: number;
  ciLow: number;
  ciHigh: number;
}

function pairs(x: Num[], y: Num[]): [number[], number[]] {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const u = x[i];
    const v = y[i];
    if (isNum(u) && isNum(v)) {
      a.push(u);
      b.push(v);
    }
  }
  return [a, b];
}

export function ranks(x: number[]): number[] {
  const idx = x.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0]);
  const out = new Array<number>(x.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k][1]] = rank;
    i = j + 1;
  }
  return out;
}

function pearsonR(a: number[], b: number[]): number {
  const ma = ssMean(a);
  const mb = ssMean(b);
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < a.length; i++) {
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  return sab / Math.sqrt(saa * sbb);
}

export function correlation(x: Num[], y: Num[], method: "pearson" | "spearman" = "pearson"): Correlation | null {
  const [a, b] = pairs(x, y);
  const n = a.length;
  if (n < 3) return null;
  const r = method === "pearson" ? pearsonR(a, b) : pearsonR(ranks(a), ranks(b));
  if (!Number.isFinite(r)) return null;
  const df = n - 2;
  const t = Math.abs(r) >= 1 ? Infinity * Math.sign(r) : r * Math.sqrt(df / (1 - r * r));
  const z = Math.atanh(Math.max(-0.9999999, Math.min(0.9999999, r)));
  const se = n > 3 ? Math.sqrt((method === "spearman" ? 1.06 : 1) / (n - 3)) : NaN;
  const zc = normalQuantile(0.975);
  return {
    method,
    n,
    missing: Math.max(x.length, y.length) - n,
    r,
    df,
    t,
    p: tTwoSided(t, df),
    ciLow: Math.tanh(z - zc * se),
    ciHigh: Math.tanh(z + zc * se),
  };
}

// --- t-tests ---

export interface TResult {
  t: number;
  df: number;
  p: number;
  meanDifference: number;
  ciLow: number;
  ciHigh: number;
  cohensD: number;
}

export interface OneSampleT extends TResult {
  n: number;
  missing: number;
  mean: number;
  sd: number;
  testValue: number;
}

export function oneSampleT(values: Num[], testValue = 0): OneSampleT | null {
  const x = clean(values);
  const n = x.length;
  if (n < 2) return null;
  const m = ssMean(x);
  const sd = Math.sqrt(sampleVariance(x));
  if (sd === 0) return null;
  const se = sd / Math.sqrt(n);
  const diff = m - testValue;
  const df = n - 1;
  const t = diff / se;
  const tc = tQuantile(0.975, df);
  return {
    n,
    missing: values.length - n,
    mean: m,
    sd,
    testValue,
    t,
    df,
    p: tTwoSided(t, df),
    meanDifference: diff,
    ciLow: diff - tc * se,
    ciHigh: diff + tc * se,
    cohensD: diff / sd,
  };
}

export interface GroupSummary {
  label: string;
  n: number;
  mean: number;
  sd: number;
}

export interface Levene {
  f: number;
  df1: number;
  df2: number;
  p: number;
}

export interface IndependentT {
  groups: [GroupSummary, GroupSummary];
  missing: number;
  levene: Levene | null;
  welch: TResult;
  student: TResult;
  /** The variant to report: Welch unless the user chose equal variances. */
  reported: "welch" | "student";
}

function summarise(label: string, x: number[]): GroupSummary {
  return { label, n: x.length, mean: ssMean(x), sd: x.length > 1 ? Math.sqrt(sampleVariance(x)) : 0 };
}

/** Levene's test, centred on the group means (as SPSS reports it). */
export function levene(groups: number[][]): Levene | null {
  const usable = groups.filter((g) => g.length > 0);
  if (usable.length < 2) return null;
  const deviations = usable.map((g) => {
    const m = ssMean(g);
    return g.map((v) => Math.abs(v - m));
  });
  const a = oneWay(deviations);
  return a ? { f: a.f, df1: a.dfBetween, df2: a.dfWithin, p: a.p } : null;
}

export function independentT(
  values: Num[],
  groups: Cat[],
  labels: [string, string],
  equalVariances = false,
): IndependentT | null {
  const a: number[] = [];
  const b: number[] = [];
  let missing = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    const g = groups[i];
    if (!isNum(v) || !isCat(g)) {
      missing += 1;
      continue;
    }
    if (g.trim() === labels[0]) a.push(v);
    else if (g.trim() === labels[1]) b.push(v);
  }
  if (a.length < 2 || b.length < 2) return null;
  const ga = summarise(labels[0], a);
  const gb = summarise(labels[1], b);
  const va = ga.sd ** 2;
  const vb = gb.sd ** 2;
  if (va === 0 && vb === 0) return null;
  const diff = ga.mean - gb.mean;
  const pooledVar = ((ga.n - 1) * va + (gb.n - 1) * vb) / (ga.n + gb.n - 2);
  const pooledSd = Math.sqrt(pooledVar);
  const d = diff / pooledSd;

  const studentSe = Math.sqrt(pooledVar * (1 / ga.n + 1 / gb.n));
  const studentDf = ga.n + gb.n - 2;
  const welchSe = Math.sqrt(va / ga.n + vb / gb.n);
  const welchDf = (va / ga.n + vb / gb.n) ** 2 / ((va / ga.n) ** 2 / (ga.n - 1) + (vb / gb.n) ** 2 / (gb.n - 1));

  const build = (se: number, df: number): TResult => {
    const t = diff / se;
    const tc = tQuantile(0.975, df);
    return { t, df, p: tTwoSided(t, df), meanDifference: diff, ciLow: diff - tc * se, ciHigh: diff + tc * se, cohensD: d };
  };

  return {
    groups: [ga, gb],
    missing,
    levene: levene([a, b]),
    welch: build(welchSe, welchDf),
    student: build(studentSe, studentDf),
    reported: equalVariances ? "student" : "welch",
  };
}

export interface PairedT extends TResult {
  n: number;
  missing: number;
  meanA: number;
  meanB: number;
  sdDifference: number;
  correlation: number | null;
}

export function pairedT(before: Num[], after: Num[]): PairedT | null {
  const [a, b] = pairs(before, after);
  const n = a.length;
  if (n < 2) return null;
  const diffs = a.map((v, i) => v - b[i]);
  const md = ssMean(diffs);
  const sd = Math.sqrt(sampleVariance(diffs));
  if (sd === 0) return null;
  const se = sd / Math.sqrt(n);
  const df = n - 1;
  const t = md / se;
  const tc = tQuantile(0.975, df);
  const r = pearsonR(a, b);
  return {
    n,
    missing: Math.max(before.length, after.length) - n,
    meanA: ssMean(a),
    meanB: ssMean(b),
    sdDifference: sd,
    correlation: Number.isFinite(r) ? r : null,
    t,
    df,
    p: tTwoSided(t, df),
    meanDifference: md,
    ciLow: md - tc * se,
    ciHigh: md + tc * se,
    cohensD: md / sd,
  };
}

// --- One-way ANOVA with Tukey HSD ---

interface OneWayCore {
  ssBetween: number;
  ssWithin: number;
  dfBetween: number;
  dfWithin: number;
  msBetween: number;
  msWithin: number;
  f: number;
  p: number;
}

function oneWay(groups: number[][]): OneWayCore | null {
  const all = groups.flat();
  const k = groups.length;
  const n = all.length;
  if (k < 2 || n - k < 1) return null;
  const grand = ssMean(all);
  let ssBetween = 0;
  let ssWithin = 0;
  for (const g of groups) {
    const m = ssMean(g);
    ssBetween += g.length * (m - grand) ** 2;
    for (const v of g) ssWithin += (v - m) ** 2;
  }
  const dfBetween = k - 1;
  const dfWithin = n - k;
  const msBetween = ssBetween / dfBetween;
  const msWithin = ssWithin / dfWithin;
  const f = msWithin === 0 ? (msBetween === 0 ? 0 : Infinity) : msBetween / msWithin;
  return { ssBetween, ssWithin, dfBetween, dfWithin, msBetween, msWithin, f, p: fUpper(f, dfBetween, dfWithin) };
}

export interface TukeyPair {
  a: string;
  b: string;
  meanDifference: number;
  se: number;
  q: number;
  p: number;
  ciLow: number;
  ciHigh: number;
}

export interface Anova extends OneWayCore {
  groups: GroupSummary[];
  missing: number;
  etaSquared: number;
  levene: Levene | null;
  tukey: TukeyPair[];
}

export function anova(values: Num[], groups: Cat[]): Anova | null {
  const byGroup = new Map<string, number[]>();
  let missing = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    const g = groups[i];
    if (!isNum(v) || !isCat(g)) {
      missing += 1;
      continue;
    }
    const key = g.trim();
    if (!byGroup.has(key)) byGroup.set(key, []);
    byGroup.get(key)!.push(v);
  }
  const labels = orderCategories([...byGroup.keys()]).filter((l) => byGroup.get(l)!.length >= 2);
  if (labels.length < 2) return null;
  const data = labels.map((l) => byGroup.get(l)!);
  const core = oneWay(data);
  if (!core || !Number.isFinite(core.f)) return null;
  const summaries = labels.map((l, i) => summarise(l, data[i]));
  const k = labels.length;
  const qc = qtukey(0.95, k, core.dfWithin);
  const tukey: TukeyPair[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const diff = summaries[i].mean - summaries[j].mean;
      const se = Math.sqrt((core.msWithin / 2) * (1 / summaries[i].n + 1 / summaries[j].n));
      const q = Math.abs(diff) / se;
      tukey.push({
        a: labels[i],
        b: labels[j],
        meanDifference: diff,
        se,
        q,
        p: Math.max(0, 1 - ptukey(q, k, core.dfWithin)),
        ciLow: diff - qc * se,
        ciHigh: diff + qc * se,
      });
    }
  }
  return {
    ...core,
    groups: summaries,
    missing,
    etaSquared: core.ssBetween / (core.ssBetween + core.ssWithin),
    levene: levene(data),
    tukey,
  };
}

// --- Simple linear regression ---

export interface Coefficient {
  estimate: number;
  se: number;
  t: number;
  p: number;
  ciLow: number;
  ciHigh: number;
}

export interface Regression {
  n: number;
  missing: number;
  intercept: Coefficient;
  slope: Coefficient;
  standardisedSlope: number;
  r: number;
  rSquared: number;
  adjustedRSquared: number;
  f: number;
  dfModel: number;
  dfResidual: number;
  p: number;
  residualSe: number;
  residualNormality: ShapiroWilk | null;
  largeResiduals: number;
}

export function regression(x: Num[], y: Num[]): Regression | null {
  const [a, b] = pairs(x, y);
  const n = a.length;
  if (n < 3) return null;
  const mx = ssMean(a);
  const my = ssMean(b);
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (a[i] - mx) ** 2;
    sxy += (a[i] - mx) * (b[i] - my);
    syy += (b[i] - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const residuals = b.map((v, i) => v - (intercept + slope * a[i]));
  const sse = residuals.reduce((s, e) => s + e * e, 0);
  const df = n - 2;
  const mse = sse / df;
  const residualSe = Math.sqrt(mse);
  const rSquared = 1 - sse / syy;
  const tc = tQuantile(0.975, df);
  const coef = (estimate: number, se: number): Coefficient => {
    const t = se === 0 ? Infinity : estimate / se;
    return { estimate, se, t, p: tTwoSided(t, df), ciLow: estimate - tc * se, ciHigh: estimate + tc * se };
  };
  const slopeSe = Math.sqrt(mse / sxx);
  const interceptSe = Math.sqrt(mse * (1 / n + (mx * mx) / sxx));
  const f = mse === 0 ? Infinity : (syy - sse) / mse;
  return {
    n,
    missing: Math.max(x.length, y.length) - n,
    intercept: coef(intercept, interceptSe),
    slope: coef(slope, slopeSe),
    standardisedSlope: slope * Math.sqrt(sxx / syy),
    r: pearsonR(a, b),
    rSquared,
    adjustedRSquared: 1 - ((1 - rSquared) * (n - 1)) / df,
    f,
    dfModel: 1,
    dfResidual: df,
    p: fUpper(f, 1, df),
    residualSe,
    residualNormality: shapiroWilk(residuals),
    largeResiduals: residualSe === 0 ? 0 : residuals.filter((e) => Math.abs(e / residualSe) > 3).length,
  };
}

// --- Shapiro–Wilk (Royston 1992/1995 approximation, n from 3 to 5,000) ---

export function shapiroWilkCoefficients(n: number): number[] {
  if (n === 3) return [-Math.SQRT1_2, 0, Math.SQRT1_2];
  const m = Array.from({ length: n }, (_, i) => normalQuantile((i + 1 - 0.375) / (n + 0.25)));
  const mm = m.reduce((s, v) => s + v * v, 0);
  const u = 1 / Math.sqrt(n);
  const poly = (c: number[], x: number) => c.reduce((s, ci, i) => s + ci * x ** i, 0);
  const an = poly([m[n - 1] / Math.sqrt(mm), 0.221157, -0.147981, -2.07119, 4.434685, -2.706056], u);
  const a = new Array<number>(n);
  if (n > 5) {
    const an1 = poly([m[n - 2] / Math.sqrt(mm), 0.042981, -0.293762, -1.752461, 5.682633, -3.582633], u);
    const phi = (mm - 2 * m[n - 1] ** 2 - 2 * m[n - 2] ** 2) / (1 - 2 * an ** 2 - 2 * an1 ** 2);
    for (let i = 0; i < n; i++) a[i] = m[i] / Math.sqrt(phi);
    a[n - 1] = an;
    a[0] = -an;
    a[n - 2] = an1;
    a[1] = -an1;
  } else {
    const phi = (mm - 2 * m[n - 1] ** 2) / (1 - 2 * an ** 2);
    for (let i = 0; i < n; i++) a[i] = m[i] / Math.sqrt(phi);
    a[n - 1] = an;
    a[0] = -an;
  }
  return a;
}

export function shapiroWilk(values: number[]): ShapiroWilk | null {
  const x = values.filter((v) => Number.isFinite(v)).sort((p, q) => p - q);
  const n = x.length;
  if (n < 3 || n > 5000 || x[0] === x[n - 1]) return null;
  const a = shapiroWilkCoefficients(n);
  const m = ssMean(x);
  const ss = x.reduce((s, v) => s + (v - m) ** 2, 0);
  const num = a.reduce((s, ai, i) => s + ai * x[i], 0) ** 2;
  const w = Math.min(1, num / ss);
  let p: number;
  if (n === 3) {
    p = Math.max(0, Math.min(1, (6 / Math.PI) * (Math.asin(Math.sqrt(w)) - Math.asin(Math.sqrt(0.75)))));
  } else if (n <= 11) {
    const gamma = -2.273 + 0.459 * n;
    const mu = 0.544 - 0.39978 * n + 0.025054 * n ** 2 - 0.0006714 * n ** 3;
    const sigma = Math.exp(1.3822 - 0.77857 * n + 0.062767 * n ** 2 - 0.0020322 * n ** 3);
    const inner = gamma - Math.log(1 - w);
    p = inner <= 0 ? 0 : 1 - normalCdf((-Math.log(inner) - mu) / sigma);
  } else {
    const l = Math.log(n);
    const mu = 0.0038915 * l ** 3 - 0.083751 * l ** 2 - 0.31082 * l - 1.5861;
    const sigma = Math.exp(0.0030302 * l ** 2 - 0.082676 * l - 0.4803);
    p = 1 - normalCdf((Math.log(1 - w) - mu) / sigma);
  }
  return { w, p, n };
}
