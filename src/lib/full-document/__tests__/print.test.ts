import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

const { CLEANUP_TASKS } = await import("@/lib/cleanup");
import { buildCover } from "@/lib/export/cover";
import { buildPrintHtml } from "@/lib/export/html";
import { resolveLayout } from "@/lib/templates/layout";
import { frontContentOf, frozenLayout } from "../print";

const brief = null;
const cover = buildCover({ brief, project: { topic: "Microfinance", title: "Microfinance" }, kind: "full-document", documentType: "Project" });
const layout = resolveLayout({ kind: "full-document", workType: "undergraduate-project", citationStyle: "apa" });

describe("full document PDF", () => {
  it("reads the written preliminary pages", () => {
    const front = frontContentOf([
      { key: "prelims", rawContent: JSON.stringify({ dedication: "To my parents.", acknowledgement: "I thank [Name of supervisor]." }) },
      { key: "abstract", rawContent: JSON.stringify({ abstract: "This study examined credit.", keywords: ["credit", "SMEs"] }) },
    ]);
    expect(front).toEqual({ dedication: "To my parents.", acknowledgement: "I thank [Name of supervisor].", abstract: "This study examined credit.", keywords: ["credit", "SMEs"] });
    expect(frontContentOf([{ key: "prelims", rawContent: "not json" }])).toEqual({ dedication: undefined, acknowledgement: undefined, abstract: undefined });
  });

  it("prints the written pages instead of placeholders, and an appendices page", () => {
    const html = buildPrintHtml({
      cover,
      kind: "full-document",
      markdown: "## Chapter 1: Introduction\n\nText.",
      references: [],
      style: "apa",
      layout,
      frontContent: { dedication: "To my parents.", abstract: "This study examined credit.", keywords: ["credit", "SMEs"] },
      appendices: true,
    });
    expect(html).toContain("To my parents.");
    expect(html).toContain("This study examined credit.");
    expect(html).toContain("credit, SMEs");
    expect(html).not.toContain("[Write your dedication here.]");
    expect(html).toContain("[Write your acknowledgements here.]");
    expect(html).toContain('class="appendices"');
  });

  it("keeps the frozen structure but the export's reference style", () => {
    const harvard = resolveLayout({ kind: "full-document", workType: "undergraduate-project", citationStyle: "harvard" });
    const frozen = frozenLayout(harvard, layout.template);
    expect(frozen.formatting.citation).toEqual(harvard.formatting.citation);
    expect(frozen.template.structure).toEqual(layout.template.structure);
    expect(frozen.front.some((f) => f.type === "title_page")).toBe(false);
  });

  it("the clean-up job picks up interrupted full documents", () => {
    expect(CLEANUP_TASKS.map((t) => t.name)).toContain("stuck-full-documents");
  });
});
