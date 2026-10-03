import { describe, expect, it } from "vitest";
import { buildContext } from "@/lib/rag/context";
import { chunk, paper } from "@/lib/rag/__tests__/fixtures";
import {
  buildInTextLabels,
  parseCitations,
  renderCitations,
  renderStructuredCitations,
  splitName,
  validateCitations,
} from "../citations";

const ctx = buildContext({
  papers: [
    paper({ id: "a", authors: [{ name: "Jane Smith" }, { name: "Ali Khan" }, { name: "Li Wei" }], year: 2021, doi: "10.1000/abc", title: "Phonics and reading" }),
    paper({ id: "b", authors: [{ name: "Maria van der Berg" }, { name: "Tom Jones" }], year: 2019, title: "Reading at home", venue: "Child Dev" }),
    paper({ id: "c", authors: [{ name: "Jane Smith" }, { name: "Bo Li" }, { name: "Ann Lee" }], year: 2021, title: "Another Smith study" }),
    paper({ id: "d", title: "Metadata only" }),
  ],
  chunks: [
    chunk({ paperId: "a", index: 3, page: 4, pageEnd: 5 }),
    chunk({ paperId: "a", index: 7, page: 9, pageEnd: 9 }),
    chunk({ paperId: "b", index: 0, page: null, pageEnd: null, source: "abstract", section: "Abstract" }),
    chunk({ paperId: "c", index: 2, page: 3, pageEnd: 3 }),
  ],
  maxTokens: 10_000,
});

describe("parseCitations", () => {
  it("parses single, grouped, page-range and paper-level markers", () => {
    const markers = parseCitations("A [P1:c3 p.4]. B [P1:c3 p.4; P2:c0]. C [P3]. D [P1:c7 pp. 9-10]. E [P1:c3, p.5].");
    expect(markers.map((m) => m.refs.map((r) => [r.paperNumber, r.chunkIndex, r.page, r.pageEnd]))).toEqual([
      [[1, 3, 4, null]],
      [
        [1, 3, 4, null],
        [2, 0, null, null],
      ],
      [[3, null, null, null]],
      [[1, 7, 9, 10]],
      [[1, 3, 5, null]],
    ]);
    expect(markers[0]).toMatchObject({ raw: "[P1:c3 p.4]", start: 2, end: 13 });
  });

  it("ignores ordinary brackets and records malformed pieces", () => {
    expect(parseCitations("See [Table 2] and [1].")).toEqual([]);
    expect(parseCitations("x [P1:c3 page four]")[0].malformed).toEqual(["P1:c3 page four"]);
  });
});

describe("validateCitations", () => {
  it("accepts refs that exist in the retrieved context", () => {
    const report = validateCitations(
      "Phonics instruction improved decoding accuracy among early readers in the trial [P1:c3 p.4]. Home reading was linked to vocabulary growth in the sample [P2:c0].",
      ctx,
    );
    expect(report).toMatchObject({ totalRefs: 2, validRefs: 2, invalidRefs: 0, ok: true, shouldRegenerate: false });
    expect(report.citedPaperIds.sort()).toEqual(["a", "b"]);
    expect(report.uncitedPaperIds.sort()).toEqual(["c", "d"]);
    expect(report.rows[0]).toEqual({ marker: "P1:c3 p.4", paperId: "a", chunkId: "a-chunk-3", page: 4, valid: true });
  });

  it("flags unknown papers, unretrieved chunks, metadata-only papers and malformed refs", () => {
    const report = validateCitations("One [P9:c1]. Two [P1:c99 p.2]. Three [P4]. Four [P1:c3 pg 4].", ctx);
    expect(report.markers.flatMap((m) => m.refs.map((r) => r.reason))).toEqual([
      "unknown_paper",
      "unknown_chunk",
      "no_source_text",
      "malformed",
    ]);
    expect(report.ok).toBe(false);
    expect(report.shouldRegenerate).toBe(true);
  });

  it("regenerates only when more than a quarter of refs are invalid; otherwise it flags", () => {
    const quarter = validateCitations("A [P1:c3]. B [P1:c3]. C [P1:c3]. D [P9:c1].", ctx);
    expect([quarter.ok, quarter.shouldRegenerate]).toEqual([false, false]);
    const half = validateCitations("A [P1:c3]. B [P1:c3]. C [P9:c1]. D [P9:c2].", ctx);
    expect(half.shouldRegenerate).toBe(true);
    const uncited = validateCitations(
      [
        "Phonics instruction improved decoding accuracy among early readers in the trial [P1:c3].",
        "Teachers in every school reported that the programme was easy to deliver and popular.",
        "Parents in the second cohort said that their children read more often at home after school.",
      ].join(" "),
      ctx,
    );
    expect([uncited.ok, uncited.shouldRegenerate]).toEqual([false, false]);
  });

  it("repairs a wrong page on a correct chunk, or rejects it when repair is off", () => {
    const text = "Decoding improved [P1:c3 p.8].";
    expect(validateCitations(text, ctx).markers[0].refs[0]).toMatchObject({ status: "repaired", resolvedPage: 4 });
    expect(validateCitations(text, ctx, { repairPages: false }).markers[0].refs[0]).toMatchObject({
      status: "invalid",
      reason: "page_mismatch",
    });
    expect(validateCitations("In range [P1:c3 p.5].", ctx).markers[0].refs[0].status).toBe("valid");
  });

  it("counts uncited substantive sentences but not hedges or short lines", () => {
    const report = validateCitations(
      [
        "## Findings",
        "",
        "Phonics instruction improved decoding accuracy among early readers in the trial [P1:c3 p.4].",
        "Teachers in every school reported that the programme was easy to deliver and popular.",
        "The sample size was not reported in the source for the follow-up phase of the study.",
        "Short line.",
      ].join("\n"),
      ctx,
    );
    expect(report.sentenceCount).toBe(2);
    expect(report.uncitedSentenceCount).toBe(1);
    expect(report.uncitedSentences[0]).toMatch(/^Teachers in every school/);
  });

  it("keeps a marker written after the full stop with its sentence", () => {
    const report = validateCitations("Phonics instruction improved decoding accuracy among early readers in the trial. [P1:c3 p.4]", ctx);
    expect(report.uncitedSentenceCount).toBe(0);
  });

  it("detects self-written author-year citations and unknown DOIs", () => {
    const report = validateCitations(
      "Earlier work agrees with this conclusion about phonics (Brown et al., 2018) [P1:c3 p.4]. See https://doi.org/10.9999/fake.1 and 10.1000/abc.",
      ctx,
    );
    expect(report.freeformCitations).toEqual(["(Brown et al., 2018)"]);
    expect(report.unknownDois).toEqual(["10.9999/fake.1"]);
    expect(report.ok).toBe(false);
  });

  it("requires citations unless disabled (for 'not addressed' answers)", () => {
    const text = "Teachers in every school reported that the programme was easy to deliver and popular.";
    expect(validateCitations(text, ctx).shouldRegenerate).toBe(true);
    expect(validateCitations("The selected papers do not address this question at all, unfortunately.", ctx, { requireCitations: false }).ok).toBe(true);
  });
});

describe("author-year rendering", () => {
  it("splits names, including particles and 'Surname, Given' form", () => {
    expect(splitName("Maria van der Berg")).toEqual({ surname: "van der Berg", initials: "M." });
    expect(splitName("Smith, John Paul")).toEqual({ surname: "Smith", initials: "J.P." });
    expect(splitName("Jean-Luc Picard")).toEqual({ surname: "Picard", initials: "J.-L." });
    expect(splitName("UNESCO")).toEqual({ surname: "UNESCO", initials: "" });
  });

  it("disambiguates same author-year labels with a/b", () => {
    const labels = buildInTextLabels(ctx.papers);
    expect(labels.get(1)).toBe("Smith et al., 2021a");
    expect(labels.get(2)).toBe("van der Berg and Jones, 2019");
    expect(labels.get(3)).toBe("Smith et al., 2021b");
    expect(labels.get(4)).toBe("Smith, 2021");
  });

  it("replaces markers without page numbers, lists each source once, flags or strips invalid refs, and builds references from metadata", () => {
    const text = "Decoding improved [P1:c3 p.4; P1:c7 p.9; P2:c0]. Fabricated [P9:c1]. Mixed [P3:c2 p.3; P8].";
    const flagged = renderCitations(text, ctx);
    expect(flagged.text).toBe(
      "Decoding improved (Smith et al., 2021a; van der Berg and Jones, 2019). Fabricated [unsupported citation]. Mixed (Smith et al., 2021b) [unsupported citation].",
    );
    const stripped = renderCitations(text, ctx, { invalid: "strip" });
    expect(stripped.text).toBe(
      "Decoding improved (Smith et al., 2021a; van der Berg and Jones, 2019). Fabricated. Mixed (Smith et al., 2021b).",
    );

    expect(flagged.references.map((r) => r.text)).toEqual([
      "Smith, J., Khan, A. and Wei, L. (2021a) Phonics and reading. Journal of Tests. https://doi.org/10.1000/abc",
      "Smith, J., Li, B. and Lee, A. (2021b) Another Smith study. Journal of Tests.",
      "van der Berg, M. and Jones, T. (2019) Reading at home. Child Dev.",
    ]);
    expect(flagged.references.find((r) => r.paperId === "b")?.basis).toBe("abstract");
    expect(flagged.references.some((r) => r.paperId === "d")).toBe(false);
  });

  it("renders structured outputs with one shared reference list", () => {
    const out = renderStructuredCitations(
      { objective: "To test phonics [P1:c3 p.4].", keyFindings: ["Gains [P3:c2 p.3].", "Not reported in the source."] },
      ctx,
    );
    expect(out.data).toEqual({
      objective: "To test phonics (Smith et al., 2021a).",
      keyFindings: ["Gains (Smith et al., 2021b).", "Not reported in the source."],
    });
    expect(out.references.map((r) => r.paperId)).toEqual(["a", "c"]);
    expect(out.report.invalidRefs).toBe(0);
  });
});
