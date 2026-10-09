import { describe, expect, it } from "vitest";
import { boxSummary, histogramBins, niceTicks, renderChart, samplePoints } from "../charts";
import { categoryValues, inferType, numericValues, parseNumber, profileColumns } from "../columns";
import { computedNumbers, numberTokens, unmatchedNumbers } from "../numbers";
import { bounded, chartId, CHART_ID_RE, pValue, resultsMarkdown } from "../report";
import { AnalysisSpecError, analysisRequestSchema, runAnalyses } from "../run";
import { detectDelimiter, headerNames, parseDelimited, splitDelimited, tableFromRecords } from "../table";

describe("table reading", () => {
  it("splits quoted fields, doubled quotes and line breaks inside quotes", () => {
    expect(splitDelimited('a,"b,c","say ""hi""\nthere"\r\n1,2,3', ",")).toEqual([
      ["a", "b,c", 'say "hi"\nthere'],
      ["1", "2", "3"],
    ]);
  });

  it("detects semicolons and tabs", () => {
    expect(detectDelimiter("a;b;c\n1;2,5;3\n4;5;6")).toBe(";");
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
  });

  it("builds a table: header, blank and repeated names, BOM, empty rows and cells", () => {
    const t = parseDelimited("\uFEFFAge,,Age\n21,x,\n\n,,\n30, y ,z");
    expect(t.headers).toEqual(["Age", "Column 2", "Age (2)"]);
    expect(t.rows).toEqual([["21", "x", null], ["30", "y", "z"]]);
    expect(headerNames([null, "a", "A"])).toEqual(["Column 1", "a", "A (2)"]);
  });

  it("drops trailing columns without a header or values", () => {
    expect(tableFromRecords([["a", "b", null], ["1", "2", null]]).headers).toEqual(["a", "b"]);
  });
});

describe("column types", () => {
  it("parses numbers with thousands separators and percentages", () => {
    expect(parseNumber("1,250")).toBe(1250);
    expect(parseNumber("45%")).toBe(45);
    expect(parseNumber("1,25")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
  });

  it("infers numeric, ordinal, categorical, identifier, date and text", () => {
    const many = (f: (i: number) => string, n = 40) => Array.from({ length: n }, (_, i) => f(i));
    expect(inferType("Score", many((i) => String(40 + i * 1.5)))).toBe("numeric");
    expect(inferType("Q1", many((i) => String((i % 5) + 1)))).toBe("ordinal");
    expect(inferType("Gender", many((i) => (i % 2 ? "Male" : "Female")))).toBe("categorical");
    expect(inferType("Respondent ID", many((i) => `R${i}`))).toBe("identifier");
    expect(inferType("S/N", many((i) => String(i + 1)))).toBe("identifier");
    expect(inferType("Date", many((i) => `2026-01-${String((i % 28) + 1).padStart(2, "0")}`))).toBe("date");
    expect(inferType("Comment", many((i) => `This is a long free-text answer number ${i} from a respondent`))).toBe("text");
  });

  it("applies missing codes and value labels", () => {
    const table = parseDelimited("Sex,Score\n1,10\n2,NA\n99,12\n1,");
    const [sex, score] = profileColumns(table);
    expect(score.missing).toBe(2);
    expect(numericValues(table.rows, score)).toEqual([10, null, 12, null]);
    const labelled = { ...sex, type: "categorical" as const, valueLabels: { "1": "Male", "2": "Female" }, missingCodes: ["99"] };
    expect(categoryValues(table.rows, labelled)).toEqual(["Male", "Female", null, "Male"]);
  });
});

const csv = [
  "ID,Gender,Group,Score,Hours,Pre,Post",
  ...Array.from({ length: 30 }, (_, i) => {
    const gender = i % 2 ? "M" : "F";
    const group = ["A", "B", "C"][i % 3];
    const hours = (i % 10) + 1;
    const score = 50 + hours * 3 + (i % 3) * 2 + (i % 4);
    return [i + 1, gender, group, score, hours, 40 + (i % 7), 45 + (i % 7) + (i % 3)].join(",");
  }),
].join("\n");

function dataset() {
  const table = parseDelimited(csv);
  const columns = profileColumns(table).map((c) => (c.name === "Hours" ? { ...c, type: "numeric" as const } : c));
  return { rows: table.rows, columns };
}

describe("running analyses", () => {
  it("runs every test kind and builds charts", () => {
    const { rows, columns } = dataset();
    const idx = (name: string) => columns.find((c) => c.name === name)!.index;
    expect(columns.find((c) => c.name === "ID")!.type).toBe("identifier");
    const request = analysisRequestSchema.parse({
      analyses: [
        { test: "descriptives", variables: [idx("Score"), idx("Hours")] },
        { test: "frequencies", variables: [idx("Gender")] },
        { test: "crosstab", row: idx("Gender"), column: idx("Group") },
        { test: "correlation", variables: [idx("Hours"), idx("Score")], method: "pearson" },
        { test: "t-one", variable: idx("Score"), testValue: 60 },
        { test: "t-independent", variable: idx("Score"), group: idx("Gender"), groups: ["F", "M"] },
        { test: "t-paired", first: idx("Pre"), second: idx("Post") },
        { test: "chi-fit", variable: idx("Group") },
        { test: "anova", variable: idx("Score"), group: idx("Group") },
        { test: "regression", predictor: idx("Hours"), outcome: idx("Score") },
      ],
    });
    const out = runAnalyses(rows, columns, request);
    expect(out.n).toBe(30);
    expect(out.blocks.every((b) => b.result !== null)).toBe(true);
    expect(out.blocks[3].result).toMatchObject({ test: "correlation" });
    expect(out.blocks[0].charts.map((c) => c.type)).toEqual(["histogram", "histogram", "box"]);
    expect(out.blocks[9].charts[0]).toMatchObject({ type: "scatter", line: expect.any(Object) });
    for (const block of out.blocks) for (const chart of block.charts) expect(renderChart(chart)).toMatch(/^<svg[\s\S]*<\/svg>$/);

    const md = resultsMarkdown(out, "abcdefgh12345");
    expect(md).toContain("Table 1: Descriptive statistics");
    expect(md).toContain("[[figure:ch_abcdefgh12345_0_0]]");
    expect(md).toMatch(/\$t\(\d+\.\d{2}\) = -?\d+\.\d{2},\\ p (=|<) \.\d{3},\\ d = -?\d+\.\d{2}\$/);
    expect(md).toContain("Tukey HSD comparisons");
    expect(md).toMatch(/\\chi\^2\(2,\\ N = 30\)/);
  });

  it("rejects a test on the wrong column type", () => {
    const { rows, columns } = dataset();
    const gender = columns.find((c) => c.name === "Gender")!.index;
    expect(() => runAnalyses(rows, columns, analysisRequestSchema.parse({ analyses: [{ test: "descriptives", variables: [gender] }] }))).toThrow(AnalysisSpecError);
  });

  it("reports a block it cannot compute instead of failing the run", () => {
    const table = parseDelimited("A,B\n1,x\n,y");
    const columns = profileColumns(table).map((c) => ({ ...c, type: c.name === "A" ? ("numeric" as const) : ("categorical" as const) }));
    const out = runAnalyses(table.rows, columns, analysisRequestSchema.parse({ analyses: [{ test: "t-one", variable: 0, testValue: 0 }] }));
    expect(out.blocks[0].result).toBeNull();
    expect(out.blocks[0].error).toBeTruthy();
  });
});

describe("APA formatting", () => {
  it("formats p and bounded values", () => {
    expect(pValue(0.0004)).toBe("< .001");
    expect(pValue(0.02512)).toBe("= .025");
    expect(pValue(1)).toBe("= 1.000");
    expect(bounded(-0.456)).toBe("-.46");
    expect(bounded(0.5)).toBe(".50");
  });

  it("chart ids fit the figure token and parse back", () => {
    const id = chartId("cm9x2abcdefghijklmnopqrs", 11, 2);
    expect(id.length).toBeLessThanOrEqual(40);
    expect(CHART_ID_RE.exec(id)?.slice(1)).toEqual(["cm9x2abcdefghijklmnopqrs", "11", "2"]);
  });
});

describe("charts", () => {
  it("bins, box summaries, sampling and ticks", () => {
    const bins = histogramBins(Array.from({ length: 100 }, (_, i) => i));
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(100);
    const box = boxSummary("x", [1, 2, 3, 4, 5, 6, 7, 8, 9, 100])!;
    expect(box.outliers).toEqual([100]);
    expect(box.max).toBe(9);
    expect(samplePoints(Array.from({ length: 5000 }, (_, i) => [i, i] as [number, number]), 100)).toHaveLength(100);
    expect(niceTicks(0, 97)).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it("escapes labels", () => {
    const svg = renderChart({ type: "bar", title: "<script>", xLabel: "a&b", categories: ["x"], series: [{ name: "Count", values: [1] }] });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
  });
});

describe("number check", () => {
  const computed = computedNumbers({ t: 2.3127, p: 0.0251, n: 48, mean: 63.456, r: -0.4567 });

  it("accepts rounded figures and ignores labels, citations and small counts", () => {
    const text = "Scores differed, $t(48) = 2.31$, p = .025, with a mean of 63.5 (Table 4) [P1:c2 p.3]; r = -.46 and 45.7% in three groups.";
    expect(unmatchedNumbers(text, computed)).toEqual([]);
  });

  it("flags invented numbers", () => {
    expect(unmatchedNumbers("The mean was 71.2 and t = 2.31.", computed)).toEqual(["71.2"]);
  });

  it("reads tokens with thousands separators and leading dots", () => {
    expect(numberTokens("1,250 and .05").map((t) => t.value)).toEqual([1250, 0.05]);
  });
});
