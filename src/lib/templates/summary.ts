import { EXPORT_COPY } from "@/lib/copy/export";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import type { Formatting } from "./schema";

/** "A4 · Times New Roman 12 · 1.5 spacing · APA 7". Client-safe. */
export function layoutSummary(formatting: Formatting): string {
  return layoutParts(formatting).join(" \u00b7 ");
}

/** The same facts as separate items: ["A4", "Times New Roman 12", "1.5 spacing", "APA 7"]. */
export function layoutParts(formatting: Formatting): string[] {
  const L = EXPORT_COPY.layout;
  const { style, edition } = formatting.citation;
  const editionNumber = edition?.match(/\d+/)?.[0];
  const citation = `${L.citation[style] ?? style}${editionNumber && style === "APA" ? ` ${editionNumber}` : ""}`;
  return [
    formatting.page.size,
    `${formatting.typography.body_font} ${formatting.typography.body_size_pt}`,
    L.spacing(formatting.spacing.line_spacing),
    citation,
  ];
}

/**
 * "From your format guide: A4 · Times New Roman 12 · 1.5 spacing · APA 7 · CHAPTER ONE", from a layout
 * resolved with the guide and without the user's typed format (`resolveLayout({ kind, workType, guide })`).
 */
export function formatGuideSummary(formatting: Formatting): string {
  const chapters = EXPORT_COPY.layout.chapterStyle[formatting.numbering.chapter_style] ?? formatting.numbering.chapter_style;
  return UPLOADS_COPY.formatGuide.summary(`${layoutSummary(formatting)} \u00b7 ${chapters}`);
}
