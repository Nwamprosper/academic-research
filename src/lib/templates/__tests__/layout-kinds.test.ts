import { describe, expect, it } from "vitest";
import { OUTPUT_KINDS, type OutputKind } from "@/lib/generation/types";
import { buildPrintDocument, printSettings } from "@/lib/export/html";
import { buildCover } from "@/lib/export/cover";
import { buildPrintReferences } from "@/lib/export/references";
import { WORK_TYPES } from "@/lib/work-types";
import { LAYOUT_KINDS, resolveLayout, screenLayout } from "../layout";
import { cssLineHeight } from "../schema";

/** Fails to compile when an output kind is added without being listed in OUTPUT_KINDS. */
const LISTED: Record<OutputKind, true> = { "lit-review": true, background: true, summary: true, qa: true, "it-report": true, presentation: true, results: true, discussion: true };

const GUIDE = { formatting: { page: { size: "Letter" as const }, typography: { body_font: "Arial" as const }, spacing: { line_spacing: 2 as const } } };

describe("every output kind takes its layout from the resolved template", () => {
  it("lists every output kind, plus the full document", () => {
    expect([...OUTPUT_KINDS].sort()).toEqual(Object.keys(LISTED).sort());
    expect(LAYOUT_KINDS).toEqual([...OUTPUT_KINDS, "full-document"]);
  });

  it.each(LAYOUT_KINDS)("%s resolves through the template chain, for every work type", (kind) => {
    for (const workType of [null, ...WORK_TYPES]) {
      const layout = resolveLayout({ kind, workType });
      expect(layout.kind).toBe(kind);
      expect(layout.template.chain.length, `${kind} ${workType}`).toBeGreaterThanOrEqual(2);
      expect(layout.formatting).toBe(layout.template.formatting);
      expect(layout.issues).toEqual([]);
    }
  });

  it.each(LAYOUT_KINDS)("%s follows the format guide, typed format and citation style on screen and in the PDF", (kind) => {
    const layout = resolveLayout({ kind, workType: "undergraduate-project", guide: GUIDE, diffs: [{ formatting: { spacing: { line_spacing: 1 } } }], citationStyle: "harvard" });
    expect(layout.formatting).toMatchObject({ page: { size: "Letter" }, typography: { body_font: "Arial" }, spacing: { line_spacing: 1 }, citation: { style: "Harvard" } });
    const leading = cssLineHeight(1);
    expect(screenLayout(layout)).toMatchObject({ lineHeight: leading });
    expect(screenLayout(layout).fontStack).toContain("Arial");
    expect(printSettings(layout)).toMatchObject({ size: "Letter" });
    const doc = buildPrintDocument({
      cover: buildCover({ brief: null, project: { topic: "Microfinance", title: "Microfinance" }, kind }),
      kind,
      markdown: "## Introduction\n\nText.",
      references: [],
      style: "harvard",
      layout,
    });
    expect(doc.html).toContain(`--doc-leading: ${leading};`);
    expect(doc.html).toContain("Arial");
  });

  it("keeps the front matter only for a full document and an IT report", () => {
    const full = resolveLayout({ kind: "full-document", workType: "masters-dissertation" });
    expect(full.titlePage).toBe(true);
    expect(full.front.length).toBeGreaterThan(0);
    expect(resolveLayout({ kind: "it-report" }).titlePage).toBe(true);
    expect(resolveLayout({ kind: "presentation" }).front).toEqual([]);
  });

  it.each(["lit-review", "background", "summary", "qa"] as const)("%s has no preliminary pages, for every work type", (kind) => {
    for (const workType of [null, ...WORK_TYPES]) {
      expect(resolveLayout({ kind, workType }), `${kind} ${workType}`).toMatchObject({ titlePage: false, front: [] });
    }
  });

  it.each(["lit-review", "background", "summary"] as const)("%s prints content and References, with no title page", (kind) => {
    const layout = resolveLayout({ kind, workType: "undergraduate-project" });
    const doc = buildPrintDocument({
      cover: buildCover({ brief: null, project: { topic: "Microfinance", title: "Microfinance" }, kind }),
      kind,
      markdown: "## Introduction\n\nText [[cite:p1@-]].",
      references: buildPrintReferences(
        [{ paperId: "p1", inText: "Bello, 2020", text: "", title: "", doi: null, url: null, basis: "abstract", cited: true }],
        new Map([["p1", { authors: [{ name: "Ade Bello" }], year: 2020, title: "Microfinance in Nigeria", venue: null, doi: null, landingUrl: null }]]),
        "apa",
      ),
      style: "apa",
      layout,
    });
    expect(doc.html).toContain('class="references"');
    expect(doc.html).not.toContain('class="title-page');
    expect(doc.html).not.toContain('class="part part-front"');
  });
});
