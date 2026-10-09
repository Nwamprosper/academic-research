import { describe, expect, it } from "vitest";
import { validateCitations } from "@/lib/ai/citations";
import { buildContext } from "@/lib/rag/context";
import { chunk, paper } from "@/lib/rag/__tests__/fixtures";
import { buildQualityReport, referenceIssues, unmatchedFigures, verifyEstimate } from "../checks";
import { applyStrictMode } from "../strict";

const ctx = buildContext({
  papers: [
    paper({ id: "a", authors: [{ name: "Jane Smith" }], year: 2021, doi: "10.1000/abc", title: "Phonics and reading outcomes" }),
    paper({ id: "b", authors: [], year: null, doi: "not-a-doi", title: "Short" }),
  ],
  chunks: [
    chunk({ paperId: "a", index: 3, page: 4, pageEnd: 5, text: "Reading scores rose by 12.5% after the programme in 40 schools." }),
    chunk({ paperId: "b", index: 0, page: null, pageEnd: null, source: "abstract", text: "An abstract." }),
  ],
  maxTokens: 10_000,
});

const BACKED = "Reading scores improved markedly after the phonics programme was introduced in primary schools [P1:c3 p.4].";
const UNBACKED = "Children who learn to read early always earn far higher incomes in later adult life.";

describe("applyStrictMode", () => {
  it("keeps cited claims and drops uncited ones, reporting what it dropped", () => {
    const result = applyStrictMode(`## Findings\n\n${BACKED} ${UNBACKED}\n\n${UNBACKED}`, ctx);
    expect(result.text).toContain("## Findings");
    expect(result.text).toContain("Reading scores improved");
    expect(result.text).not.toContain("higher incomes");
    expect(result.removedCount).toBe(2);
    expect(result.removed[0]).toContain("higher incomes");
  });

  it("drops a sentence whose only citation matches no supplied source", () => {
    const result = applyStrictMode("Reading scores improved markedly after the phonics programme was introduced in schools [P9:c1].", ctx);
    expect(result.removedCount).toBe(1);
    expect(result.text).toBe("");
  });

  it("keeps headings, tables, short sentences and 'not reported' statements", () => {
    const text = "## Method\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nSee below.\n\nThe effect size is not reported in the source for this subgroup of learners.";
    const result = applyStrictMode(text, ctx);
    expect(result.removedCount).toBe(0);
    expect(result.text).toContain("| a | b |");
    expect(result.text).toContain("not reported in the source");
  });

  it("claims left after strict mode all validate", () => {
    const result = applyStrictMode(`${BACKED} ${UNBACKED}`, ctx);
    const report = validateCitations(result.text, ctx);
    expect(report.uncitedSentenceCount).toBe(0);
    expect(report.invalidRefs).toBe(0);
  });
});

describe("verification checks", () => {
  it("flags missing author, year, a short title and a malformed DOI, from stored metadata only", () => {
    const issues = referenceIssues({ authors: [], year: null, doi: "not-a-doi", title: "Short", venue: null, landingUrl: null } as never);
    expect(issues).toHaveLength(4);
    expect(referenceIssues({ authors: [{ name: "Jane Smith" }], year: 2021, doi: "10.1000/abc", title: "A proper title here", venue: null, landingUrl: null } as never)).toEqual([]);
    expect(referenceIssues({ authors: [{ name: "A B" }], year: 2999, doi: "10.1000/abc", title: "A proper title here", venue: null, landingUrl: null } as never, new Date("2026-10-09"))).toHaveLength(1);
  });

  it("finds figures that are not in the cited passage, and ignores years and matching figures", () => {
    const ok = "Scores rose by 12.5% in 40 schools in 2021 [P1:c3 p.4].";
    const bad = "Scores rose by 37.2% in 40 schools [P1:c3 p.4].";
    expect(unmatchedFigures(ok, ctx)).toEqual([]);
    const found = unmatchedFigures(bad, ctx);
    expect(found).toHaveLength(1);
    expect(found[0].figures).toEqual(["37.2%"]);
  });

  it("builds a please-confirm list and never claims correctness", () => {
    const text = "Scores rose by 37.2% across the schools in the study [P1:c3 p.4]. Another point was made about the weak abstract only source [P2:c0].";
    const report = validateCitations(text, ctx, { requireCitations: false });
    const quality = buildQualityReport({ text, ctx, report, removed: ["x"], removedCount: 1 });
    const kinds = quality.confirm.map((c) => c.kind);
    expect(kinds).toEqual(expect.arrayContaining(["reference", "source", "figure", "claims"]));
    expect(quality.tier).toBe("priority");
    expect(JSON.stringify(quality)).not.toMatch(/100\s?%\s*accura/i);
  });

  it("estimates the extra pass from the size of the job", () => {
    expect(verifyEstimate(10, 2)).toBe("20 seconds");
    expect(verifyEstimate(400, 20)).toBe("3 minutes");
    expect(verifyEstimate(100000, 500)).toBe("10 minutes");
  });
});
