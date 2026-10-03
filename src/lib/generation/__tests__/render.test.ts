import { describe, expect, it, vi } from "vitest";
import { validateCitations } from "@/lib/ai/citations";
import { AIConfigError, AIOutputError, AIProviderError } from "@/lib/ai/errors";
import { OUTPUT_COPY } from "@/lib/copy";
import { buildContext } from "@/lib/rag/context";
import { chunk, paper } from "@/lib/rag/__tests__/fixtures";
import { GenerationInputError, missingConfig, publicErrorMessage, taskFor } from "../config";
import { citeText, toPlainText, UNSUPPORTED_FLAG } from "../plain";
import { buildReferences, detailedSummaryToMarkdown, mergeValidations, summariseReport, toDisplayContent } from "../render";
import { formatCiteToken, outputKindOf, parseCiteToken, type StoredReference } from "../types";

function fixture() {
  const papers = [
    paper({ id: "pa", authors: [{ name: "Jane Smith" }], year: 2021, doi: "10.1000/a" }),
    paper({ id: "pb", authors: [{ name: "Chidi Okafor" }, { name: "Ada Eze" }], year: 2019, abstract: "Abstract." }),
  ];
  const ctx = buildContext({
    papers,
    chunks: [chunk({ paperId: "pa", index: 0, page: 4, pageEnd: 4 }), chunk({ paperId: "pb", index: 0, page: null, pageEnd: null, source: "abstract" })],
    maxTokens: 10_000,
  });
  return { papers, ctx };
}

describe("cite tokens", () => {
  it("round-trips refs and invalid counts", () => {
    const token = { refs: [{ paperId: "pa", page: 4 }, { paperId: "pb", page: null }], invalid: 1 };
    expect(parseCiteToken(formatCiteToken(token).slice(7, -2))).toEqual(token);
  });
});

describe("toDisplayContent", () => {
  it("replaces markers with resolved tokens and keeps invalid ones counted", () => {
    const { ctx } = fixture();
    const text = "Scores rose in the intervention group across schools [P1:c0 p.4]. Teachers reported more engagement in classrooms [P2:c0; P9:c1].";
    const report = validateCitations(text, ctx);
    const display = toDisplayContent(text, report);
    expect(display).toContain("[[cite:pa@4]]");
    expect(display).toContain("[[cite:pb@-|!1]]");
    expect(display).not.toMatch(/\[P\d/);
  });
});

describe("citation check with mathematics", () => {
  it("does not count display equations or table rows as uncited sentences", () => {
    const { ctx } = fixture();
    const text = [
      "The mean score was calculated from the two reported group means in the study [P1:c0 p.4].",
      "",
      "$$",
      "\\begin{aligned} \\bar{x} &= \\frac{12.4 + 15.1}{2} \\\\ &= 13.75 \\end{aligned}",
      "$$",
      "",
      "| Group | Mean score reported for the participating schools in this sample |",
      "| --- | --- |",
      "| Control group of pupils in the first cohort of the programme | $12.4$ |",
    ].join("\n");
    const report = validateCitations(text, ctx);
    expect(report.uncitedSentenceCount).toBe(0);
    expect(report.uncitedParagraphCount).toBe(0);
    expect(report.ok).toBe(true);
  });
});

describe("references and plain text", () => {
  it("builds Harvard entries from metadata only and renders citations for the clipboard", () => {
    const { ctx } = fixture();
    const refs = buildReferences(ctx.papers, ["pa"]);
    expect(refs).toHaveLength(2);
    const smith = refs.find((r) => r.paperId === "pa")!;
    expect(smith).toMatchObject({ inText: "Smith, 2021", cited: true, basis: "pdf", url: "https://doi.org/10.1000/a" });
    expect(refs.find((r) => r.paperId === "pb")).toMatchObject({ inText: "Okafor and Eze, 2019", cited: false, basis: "abstract" });

    const plain = toPlainText("## Heading\n\n[[paper:pa]]\n\nA finding [[cite:pa@4|!1]].", refs, "References");
    expect(plain).toContain(`A finding (Smith, 2021) ${UNSUPPORTED_FLAG}.`);
    expect(plain).not.toContain("[[paper:");
    expect(plain).toContain("References\n\nSmith, J. (2021) Study pa.");
    expect(plain).not.toContain("Okafor, C.");
  });

  it("flags tokens that point to papers outside the reference list", () => {
    const refs = new Map<string, StoredReference>();
    expect(citeText({ refs: [{ paperId: "zz", page: 1 }], invalid: 0 }, refs)).toBe(UNSUPPORTED_FLAG);
  });
});

describe("structured summaries", () => {
  it("keeps markers and writes the not-reported text for empty statistics", () => {
    const md = detailedSummaryToMarkdown({
      objective: "To test [P1:c0 p.4].",
      researchProblem: "Not reported in the source.",
      methodology: "Survey [P1:c0].",
      samplePopulation: "Teachers [P1:c0].",
      keyFindings: ["Scores rose [P1:c0 p.4]."],
      conclusions: "Promising [P1:c0].",
      limitations: ["Not reported in the source."],
      recommendations: ["Replicate [P1:c0]."],
      keyConcepts: ["engagement"],
      keyStatistics: [],
    });
    expect(md).toContain("#### Objective\n\nTo test [P1:c0 p.4].");
    expect(md).toContain("#### Key findings\n\n- Scores rose [P1:c0 p.4].");
    expect(md).toContain("#### Key statistics\n\nNot reported in the source.");
  });
});

describe("validation summaries", () => {
  it("merges section summaries", () => {
    const { ctx } = fixture();
    const a = summariseReport(validateCitations("Scores rose in the intervention group [P1:c0 p.4].", ctx), {
      regenerated: false,
      papersWithoutText: [],
      lowRelevance: false,
    });
    const b = summariseReport(validateCitations("Teachers reported more engagement overall [P7:c0].", ctx), {
      regenerated: true,
      papersWithoutText: ["pc"],
      lowRelevance: false,
    });
    const merged = mergeValidations([a, b]);
    expect(merged).toMatchObject({ ok: false, regenerated: true, totalRefs: 2, invalidRefs: 1, papersWithoutText: ["pc"] });
  });
});

describe("config and errors", () => {
  it("maps tasks and kinds", () => {
    expect(taskFor("summary", "detailed")).toBe("paper-summary-detailed");
    expect(taskFor("lit-review")).toBe("lit-review");
    expect(outputKindOf("paper-summary-basic")).toBe("summary");
    expect(outputKindOf("qa")).toBe("qa");
  });

  it("reports the first missing key without network calls", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(missingConfig("lit-review")).toMatchObject({ envVar: "ANTHROPIC_API_KEY" });
    expect(missingConfig("lit-review")).toBeInstanceOf(AIConfigError);
  });

  it("needs only the Anthropic key for drafting (embeddings are optional)", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "set");
    vi.stubEnv("OPENAI_API_KEY", "");
    for (const task of ["paper-summary-basic", "qa", "lit-review", "it-report"] as const) expect(missingConfig(task)).toBeNull();
  });

  it("never exposes provider details", () => {
    expect(publicErrorMessage(new AIConfigError("OPENAI_API_KEY"))).toBe(OUTPUT_COPY.errors.notConfigured);
    expect(publicErrorMessage(new AIProviderError("anthropic", "anthropic request failed with status 429", { status: 429 }))).toBe(
      OUTPUT_COPY.errors.busy,
    );
    expect(publicErrorMessage(new AIProviderError("openai", "secret detail", { status: 400 }))).toBe(OUTPUT_COPY.errors.failed);
    expect(publicErrorMessage(new AIOutputError("truncated", "cut off"))).toBe(OUTPUT_COPY.errors.truncated);
    expect(publicErrorMessage(new GenerationInputError("Select more papers."))).toBe("Select more papers.");
    expect(publicErrorMessage(new Error("connection string postgres://user:pw@host"))).toBe(OUTPUT_COPY.errors.failed);
  });
});
