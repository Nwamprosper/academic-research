import { describe, expect, it } from "vitest";
import { applyCodeFixes, oneParagraph, runChecks, tablesOf } from "../check";

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
const byId = (items: ReturnType<typeof runChecks>) => Object.fromEntries(items.map((i) => [i.id, i]));

describe("runChecks", () => {
  const good = [
    "## Chapter 1: Introduction",
    "",
    "### Background",
    "",
    "Enrolment rose, as {{table:growth}} shows [[cite:p1@-]].",
    "",
    "{{table:growth}} Growth of enrolment",
    "",
    "| Year | Pupils |",
    "|---|---|",
    "| 2020 | 10 |",
    "",
    "## References",
  ].join("\n");

  it("passes a clean document with ticks and short labels", () => {
    const items = byId(runChecks({ body: good, abstract: words(276), listedKeys: ["p1"], abstractRules: { words: [250, 300], paragraphs: 1 }, rules: { noDecimalHeadings: true } }));
    expect(items["abstract-length"]).toMatchObject({ ok: true, label: "Abstract 276 words" });
    expect(items["abstract-paragraph"].ok).toBe(true);
    expect(items["heading-levels"].ok).toBe(true);
    expect(items["no-decimal"].ok).toBe(true);
    expect(items.tables).toMatchObject({ ok: true, label: "All tables captioned" });
    expect(items["tables-mentioned"].ok).toBe(true);
    expect(items.references).toMatchObject({ ok: true, label: "1 cited, 1 listed" });
    expect(items.placeholders.ok).toBe(true);
    expect(items.wording.ok).toBe(true);
  });

  it("flags each kind of problem", () => {
    const bad = [
      "## Chapter 1",
      "#### Skipped",
      "### 1.1 Typed number",
      "Text with [Insert topic] and a delve into things [[cite:p9@-]].",
      "",
      "| a | b |",
      "|---|---|",
      "| 1 | 2 |",
    ].join("\n");
    const items = byId(runChecks({ body: bad, abstract: `${words(100)}\n\n${words(100)}`, listedKeys: ["p1"], abstractRules: { words: [250, 300], paragraphs: 1 }, rules: { noDecimalHeadings: true } }));
    expect(items["abstract-length"]).toMatchObject({ ok: false, fix: "section" });
    expect(items["abstract-paragraph"]).toMatchObject({ ok: false, fix: "code" });
    expect(items["heading-levels"].ok).toBe(false);
    expect(items["no-decimal"]).toMatchObject({ ok: false, fix: "code" });
    expect(items.tables.label).toBe("1 table without a caption");
    expect(items.references.ok).toBe(false);
    expect(items.placeholders.ok).toBe(false);
    expect(items.wording.ok).toBe(false);
  });

  it("flags a table that is captioned but never mentioned", () => {
    const body = "{{table:t}} Caption only\n\n| a |\n|---|\n| 1 |";
    expect(byId(runChecks({ body, listedKeys: [] }))["tables-mentioned"].ok).toBe(false);
  });

  it("checks section order when the profile asks", () => {
    const body = "## 1. Introduction\n\n## 2. Factors\n\n## 3. Conclusion";
    const ok = byId(runChecks({ body, listedKeys: [], rules: { sectionOrder: ["introduction", "conclusion"] } }));
    const bad = byId(runChecks({ body, listedKeys: [], rules: { sectionOrder: ["conclusion", "introduction"] } }));
    expect(ok["section-order"].ok).toBe(true);
    expect(bad["section-order"].ok).toBe(false);
  });
});

describe("code fixes", () => {
  it("removes typed decimal numbers from headings only where forbidden", () => {
    const text = "## Chapter 2\n\n### 2.1 Background\n#### 2.1.1 Aims\n\nSee 2.1 for more.";
    expect(applyCodeFixes(text, { noDecimalHeadings: true })).toBe("## Chapter 2\n\n### Background\n#### Aims\n\nSee 2.1 for more.");
    expect(applyCodeFixes(text, {})).toBe(text);
  });

  it("joins an abstract into one paragraph", () => {
    expect(oneParagraph("One.\n\nTwo   words.")).toBe("One. Two words.");
  });

  it("finds tables and their captions", () => {
    expect(tablesOf("Table 1: Sizes\n\n| a |\n|---|\n\n| b |\n|---|")).toEqual([
      { captioned: true, caption: "Table 1: Sizes" },
      { captioned: false, caption: null },
    ]);
  });
});
