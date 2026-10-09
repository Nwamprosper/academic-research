import type { AnalysisBlock, AnalysisOutput, BlockResult } from "./run";
import type { TResult } from "./stats";

// The computed results as Markdown: numbered tables ("Table 3: …"), APA-style statistics in LaTeX and a
// figure line for each chart. Deterministic: the same results always give the same text.

const dash = "–";

/** Fixed decimals with a true minus sign avoided (plain hyphen, as KaTeX and Word both accept it). */
export function num(v: number | null | undefined, dp = 2): string {
  if (v == null || !Number.isFinite(v)) return dash;
  const s = v.toFixed(dp);
  return s === `-${(0).toFixed(dp)}` ? (0).toFixed(dp) : s;
}

/** Values bounded by 1 (p, r, η², V) without the leading zero, as APA style asks. */
export function bounded(v: number | null | undefined, dp = 2): string {
  if (v == null || !Number.isFinite(v)) return dash;
  return num(v, dp).replace(/^(-?)0\./, "$1.");
}

/** "= .025" or "< .001". */
export function pValue(p: number | null | undefined): string {
  if (p == null || !Number.isFinite(p)) return dash;
  if (p < 0.001) return "< .001";
  return `= ${bounded(Math.min(p, 1), 3)}`;
}

/** p for a table cell: ".025" or "< .001". */
export function pCell(p: number | null | undefined): string {
  return pValue(p).replace(/^= /, "");
}

const count = (n: number) => n.toLocaleString("en-GB");
const pct = (v: number) => `${num(v, 1)}%`;
const df = (v: number) => (Number.isInteger(v) ? String(v) : num(v, 2));
const ci = (lo: number, hi: number, dp = 2) => `[${num(lo, dp)}, ${num(hi, dp)}]`;
const ciBounded = (lo: number, hi: number) => `[${bounded(lo)}, ${bounded(hi)}]`;
const cellText = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

function table(head: string[], rows: string[][]): string {
  return [`| ${head.map(cellText).join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(cellText).join(" | ")} |`)].join("\n");
}

/** Chart ids placed with `[[figure:…]]`: `ch_<runId>_<block>_<chart>`. */
export function chartId(runId: string, block: number, chart: number): string {
  return `ch_${runId}_${block}_${chart}`;
}

export const CHART_ID_RE = /^ch_([a-z0-9]{8,30})_(\d{1,2})_(\d{1,2})$/;

type Writer = { tables: number; out: string[] };

function addTable(w: Writer, title: string, head: string[], rows: string[][]) {
  w.tables += 1;
  w.out.push(`Table ${w.tables}: ${title}`, "", table(head, rows), "");
}

const stat = (s: string) => `$${s}$`;

function tLine(r: TResult, dfDigits = false): string {
  const dfText = dfDigits ? num(r.df, 2) : df(r.df);
  return stat(`t(${dfText}) = ${num(r.t)},\\ p ${pValue(r.p)},\\ d = ${num(r.cohensD)}`);
}

function writeBlock(w: Writer, result: BlockResult) {
  switch (result.test) {
    case "descriptives":
      addTable(
        w,
        "Descriptive statistics",
        ["Variable", "N", "Missing", "Mean", "SD", "Median", "IQR", "Min", "Max", "Skewness", "Kurtosis", "Shapiro–Wilk p"],
        result.rows.map(({ variable, result: d }) => [
          variable,
          count(d.n),
          count(d.missing),
          num(d.mean),
          num(d.sd),
          num(d.median),
          num(d.iqr),
          num(d.min),
          num(d.max),
          num(d.skewness),
          num(d.kurtosis),
          d.normality ? pCell(d.normality.p) : dash,
        ]),
      );
      return;
    case "frequencies":
      for (const { variable, result: f } of result.tables) {
        addTable(w, `Frequencies of ${variable}`, ["Value", "Frequency", "Percent", "Valid percent", "Cumulative percent"], [
          ...f.rows.map((r) => [r.value, count(r.count), pct(r.percent), pct(r.validPercent), pct(r.cumulativePercent)]),
          ...(f.missing ? [["Missing", count(f.missing), pct((f.missing / (f.n + f.missing)) * 100), dash, dash]] : []),
          ["Total", count(f.n + f.missing), pct(100), dash, dash],
        ]);
      }
      return;
    case "crosstab": {
      const r = result.result;
      const t = r.table;
      addTable(
        w,
        `${result.row} by ${result.column}: counts (row percentages)`,
        [result.row, ...t.columns, "Total"],
        [
          ...t.rows.map((label, i) => [
            label,
            ...t.columns.map((_, j) => `${count(t.observed[i][j])} (${pct((t.observed[i][j] / t.rowTotals[i]) * 100)})`),
            count(t.rowTotals[i]),
          ]),
          ["Total", ...t.columnTotals.map(count), count(t.n)],
        ],
      );
      w.out.push(stat(`\\chi^2(${r.df},\\ N = ${count(t.n)}) = ${num(r.chiSquare)},\\ p ${pValue(r.p)},\\ V = ${bounded(r.cramersV)}`), "");
      if (r.fisherP !== null) w.out.push(`Fisher's exact test: ${stat(`p ${pValue(r.fisherP)}`)}`, "");
      return;
    }
    case "correlation": {
      const symbol = result.method === "pearson" ? "r" : "r_s";
      addTable(
        w,
        `${result.method === "pearson" ? "Pearson" : "Spearman"} correlations`,
        ["Variable 1", "Variable 2", "N", result.method === "pearson" ? "r" : "rho", "95% CI", "p"],
        result.pairs.map(({ a, b, result: c }) => [a, b, count(c.n), bounded(c.r), ciBounded(c.ciLow, c.ciHigh), pCell(c.p)]),
      );
      if (result.pairs.length === 1) {
        const c = result.pairs[0].result;
        w.out.push(stat(`${symbol}(${c.df}) = ${bounded(c.r)},\\ p ${pValue(c.p)}`), "");
      }
      return;
    }
    case "t-one": {
      const r = result.result;
      addTable(w, `One-sample t-test: ${result.variable}`, ["Variable", "N", "Mean", "SD", "Test value", "Mean difference", "95% CI"], [
        [result.variable, count(r.n), num(r.mean), num(r.sd), num(r.testValue), num(r.meanDifference), ci(r.ciLow, r.ciHigh)],
      ]);
      w.out.push(tLine(r), "");
      return;
    }
    case "t-independent": {
      const r = result.result;
      const reported = r[r.reported];
      addTable(w, `${result.variable} by ${result.group}`, [result.group, "N", "Mean", "SD"], r.groups.map((g) => [g.label, count(g.n), num(g.mean), num(g.sd)]));
      if (r.levene) w.out.push(`Levene's test: ${stat(`F(${r.levene.df1}, ${r.levene.df2}) = ${num(r.levene.f)},\\ p ${pValue(r.levene.p)}`)}`, "");
      w.out.push(
        `${r.reported === "welch" ? "Welch's t-test (equal variances not assumed)" : "Student's t-test (equal variances assumed)"}: ${tLine(reported, r.reported === "welch")}, mean difference ${num(reported.meanDifference)}, 95% CI ${ci(reported.ciLow, reported.ciHigh)}`,
        "",
      );
      return;
    }
    case "t-paired": {
      const r = result.result;
      addTable(w, `Paired-samples t-test: ${result.first} and ${result.second}`, ["Measure", "N", "Mean"], [
        [result.first, count(r.n), num(r.meanA)],
        [result.second, count(r.n), num(r.meanB)],
      ]);
      w.out.push(`${tLine(r)}, mean difference ${num(r.meanDifference)} (SD ${num(r.sdDifference)}), 95% CI ${ci(r.ciLow, r.ciHigh)}`, "");
      return;
    }
    case "chi-fit": {
      const r = result.result;
      addTable(
        w,
        `Observed and expected frequencies of ${result.variable}`,
        ["Category", "Observed", "Expected", "Residual"],
        r.categories.map((c, i) => [c, count(r.observed[i]), num(r.expected[i]), num(r.observed[i] - r.expected[i])]),
      );
      w.out.push(stat(`\\chi^2(${r.df},\\ N = ${count(r.n)}) = ${num(r.chiSquare)},\\ p ${pValue(r.p)}`), "");
      return;
    }
    case "anova": {
      const r = result.result;
      addTable(w, `${result.variable} by ${result.group}`, [result.group, "N", "Mean", "SD"], r.groups.map((g) => [g.label, count(g.n), num(g.mean), num(g.sd)]));
      addTable(w, `One-way ANOVA: ${result.variable} by ${result.group}`, ["Source", "Sum of squares", "df", "Mean square", "F", "p"], [
        ["Between groups", num(r.ssBetween), String(r.dfBetween), num(r.msBetween), num(r.f), pCell(r.p)],
        ["Within groups", num(r.ssWithin), String(r.dfWithin), num(r.msWithin), dash, dash],
        ["Total", num(r.ssBetween + r.ssWithin), String(r.dfBetween + r.dfWithin), dash, dash, dash],
      ]);
      w.out.push(stat(`F(${r.dfBetween}, ${r.dfWithin}) = ${num(r.f)},\\ p ${pValue(r.p)},\\ \\eta^2 = ${bounded(r.etaSquared)}`), "");
      if (r.levene) w.out.push(`Levene's test: ${stat(`F(${r.levene.df1}, ${r.levene.df2}) = ${num(r.levene.f)},\\ p ${pValue(r.levene.p)}`)}`, "");
      addTable(
        w,
        "Tukey HSD comparisons",
        ["Comparison", "Mean difference", "SE", "p", "95% CI"],
        r.tukey.map((t) => [`${t.a} vs ${t.b}`, num(t.meanDifference), num(t.se), pCell(t.p), ci(t.ciLow, t.ciHigh)]),
      );
      return;
    }
    case "regression": {
      const r = result.result;
      addTable(w, `Regression of ${result.outcome} on ${result.predictor}`, ["Term", "B", "SE", "Beta", "t", "p", "95% CI"], [
        ["(Constant)", num(r.intercept.estimate), num(r.intercept.se), dash, num(r.intercept.t), pCell(r.intercept.p), ci(r.intercept.ciLow, r.intercept.ciHigh)],
        [result.predictor, num(r.slope.estimate), num(r.slope.se), num(r.standardisedSlope), num(r.slope.t), pCell(r.slope.p), ci(r.slope.ciLow, r.slope.ciHigh)],
      ]);
      w.out.push(
        stat(`R^2 = ${bounded(r.rSquared)},\\ R^2_{adj} = ${bounded(r.adjustedRSquared)},\\ F(1, ${r.dfResidual}) = ${num(r.f)},\\ p ${pValue(r.p)}`),
        "",
      );
      return;
    }
  }
}

function writeAnalysis(w: Writer, block: AnalysisBlock, index: number, runId: string) {
  w.out.push(`### ${block.title}`, "");
  if (!block.result) {
    w.out.push(block.error ?? "This analysis could not be computed.", "");
    return;
  }
  writeBlock(w, block.result);
  block.charts.forEach((_, k) => w.out.push(`[[figure:${chartId(runId, index, k)}]]`, ""));
  if (block.warnings.length) w.out.push(`Note. ${block.warnings.join(" ")}`, "");
}

/** The whole set of results as Markdown (no heading of its own). */
export function resultsMarkdown(output: AnalysisOutput, runId: string): string {
  const w: Writer = { tables: 0, out: [] };
  w.out.push(`Significance level: ${stat(`\\alpha = ${bounded(output.alpha)}`)}. Cases in the dataset: ${count(output.n)}.`, "");
  output.blocks.forEach((block, i) => writeAnalysis(w, block, i, runId));
  return w.out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
