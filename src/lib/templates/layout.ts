/**
 * The layout of one document: the one source of truth for the PDF export and the on-screen document.
 * Chain: the general academic root of the document type → the Nigerian layer → the project's format
 * guide (user_upload) → the user's instruction layers (project format, then this document's
 * instructions) → the chosen citation style. The output kind then decides which preliminary pages
 * print: a full document and an IT report keep the template's full front matter, a presentation's PDF
 * gets a title page only, and every other output (literature review, background, summary, answer) has
 * none — just the content and References. Client-safe and pure.
 */
import { captionSeparator, type FigureNumbering } from "@/lib/figures/markdown";
import { OUTPUT_KINDS, type OutputKind } from "@/lib/generation/types";
import { normaliseWorkType } from "@/lib/work-types";
import { formatGuideTemplate } from "./format-guide";
import { instructionTemplate, instructionTexts, isEmptyDiff, parseFormatText, type TemplateDiff } from "./instruction";
import { baseTemplateId, DOCUMENT_TYPE_BY_WORK_TYPE, libraryTemplate } from "./library";
import { buildChain, resolveTemplate, type ResolveIssue } from "./resolve";
import { docTypeProfile } from "@/lib/schools/profile";
import { schoolLayer } from "./schools";
import { cssLineHeight, type DocumentType, type Formatting, type FormattingDiff, type FrontItem, type ResolvedTemplate } from "./schema";

export type CitationStyleId = "apa" | "harvard" | "mla" | "chicago" | "vancouver" | "ieee" | "unizik";

/** Everything that prints: every output kind, plus the full document written chapter by chapter. */
export const LAYOUT_KINDS = [...OUTPUT_KINDS, "full-document"] as const;
export type LayoutKind = OutputKind | "full-document";

export type DocumentLayout = {
  kind: LayoutKind;
  documentType: DocumentType;
  template: ResolvedTemplate;
  formatting: Formatting;
  titlePage: boolean;
  /** Preliminary pages after the title page, in printed order. */
  front: FrontItem[];
  /** True when the user's own words changed anything. */
  custom: boolean;
  /** True when the project's format guide changed anything. */
  guided: boolean;
  /** Ops from the user's layers that could not apply (e.g. removing a page the template does not have). */
  issues: ResolveIssue[];
};

export function documentTypeFor(kind: LayoutKind, workType?: string | null): DocumentType {
  if (kind === "it-report") return "siwes_report";
  if (kind === "presentation") return "presentation";
  return DOCUMENT_TYPE_BY_WORK_TYPE[normaliseWorkType(workType)];
}

const CITATION: Record<CitationStyleId, FormattingDiff["citation"]> = {
  apa: { style: "APA", edition: "7th", in_text_format: "author-date" },
  harvard: { style: "Harvard", edition: null, in_text_format: "author-date" },
  mla: { style: "MLA", edition: "9th", in_text_format: "author-date" },
  chicago: { style: "Chicago", edition: "17th", in_text_format: "author-date" },
  vancouver: { style: "Vancouver", edition: null, in_text_format: "numeric", sort_order: "order-of-appearance" },
  ieee: { style: "IEEE", edition: null, in_text_format: "numeric", sort_order: "order-of-appearance" },
  unizik: { style: "other", edition: null, in_text_format: "author-date" },
};

/** Output kinds a school format applies to: the full document and the I.T. report. */
const SCHOOL_KINDS = new Set<LayoutKind>(["full-document", "it-report"]);

const TITLE_TYPES = new Set<FrontItem["type"]>(["title_page", "cover_page"]);
/** Preliminary pages belong only to full documents and IT reports; other outputs are content plus References. */
const WITH_FRONT_MATTER = new Set<LayoutKind>(["full-document", "it-report"]);

export function resolveLayout(input: {
  kind: LayoutKind;
  workType?: string | null;
  /** The brief's country: it picks the country layer (Nigeria, or none set, uses the Nigerian layer). */
  country?: string | null;
  /** The project's format guide (see `format-guide-ai.ts`); typed format and instructions override it. */
  guide?: TemplateDiff | null;
  /** The user's instruction layers, in priority order (see `instructionTexts`). */
  diffs?: TemplateDiff[];
  /** The style the references print in; it decides formatting.citation's style and edition. */
  citationStyle?: CitationStyleId;
  /** The project's school format (null or unknown: the default); a school adds a layer after the country layer. */
  school?: string | null;
}): DocumentLayout {
  const documentType = documentTypeFor(input.kind, input.workType);
  const chain = buildChain(baseTemplateId(documentType, input.country), libraryTemplate);
  const schoolDoc = SCHOOL_KINDS.has(input.kind) ? docTypeProfile(input.school, input.kind === "it-report" ? "it-report" : input.workType) : undefined;
  if (schoolDoc && input.school) chain.push(schoolLayer(resolveTemplate(chain), schoolDoc, chain[chain.length - 1].template_id, input.school));
  const guided = Boolean(input.guide && !isEmptyDiff(input.guide));
  if (guided) chain.push(formatGuideTemplate(input.guide!, chain[chain.length - 1].template_id));
  const diffs = (input.diffs ?? []).filter((d) => !isEmptyDiff(d));
  diffs.forEach((diff, i) => chain.push(instructionTemplate(diff, chain[chain.length - 1].template_id, i + 1)));
  if (input.citationStyle) chain.push(instructionTemplate({ formatting: { citation: CITATION[input.citationStyle] } }, chain[chain.length - 1].template_id, diffs.length + 1));

  const issues: ResolveIssue[] = [];
  const template = resolveTemplate(chain, { onIssue: (issue) => issues.push(issue) });
  const front = template.structure.front_matter;
  const hasTitle = front.some((f) => TITLE_TYPES.has(f.type));
  const shaped = WITH_FRONT_MATTER.has(input.kind)
    ? { titlePage: hasTitle, front: front.filter((f) => !TITLE_TYPES.has(f.type)) }
    : input.kind === "presentation"
      ? { titlePage: hasTitle, front: [] }
      : { titlePage: false, front: [] };
  return { kind: input.kind, documentType, template, formatting: template.formatting, ...shaped, custom: diffs.length > 0, guided, issues };
}

/** Diffs read offline from the user's texts (no network): the fallback, and what pages render without a cache. */
export function fallbackDiffs(documentFormat?: string | null, instructions?: string | null): TemplateDiff[] {
  return instructionTexts(documentFormat, instructions).map(parseFormatText);
}

/**
 * Layout from the user's own format text, read offline. `cached` maps a text to a diff the reader has
 * already produced (see `instruction-ai.ts`); texts without one use the regex fallback.
 */
export function resolveFormat(
  kind: LayoutKind,
  documentFormat?: string | null,
  instructions?: string | null,
  options: {
    workType?: string | null;
    country?: string | null;
    citationStyle?: CitationStyleId;
    cached?: (text: string) => TemplateDiff | undefined;
    guide?: TemplateDiff | null;
  } = {},
): DocumentLayout {
  const diffs = instructionTexts(documentFormat, instructions).map((text) => options.cached?.(text) ?? parseFormatText(text));
  return resolveLayout({ kind, workType: options.workType, country: options.country, guide: options.guide, diffs, citationStyle: options.citationStyle });
}

/* ---------------------------------------------------------------- derived values */

const FONT_STACKS: Record<string, { stack: string; sans: boolean }> = {
  "times new roman": { stack: "'Times New Roman', Tinos, Times, serif", sans: false },
  arial: { stack: "Arial, Arimo, Helvetica, sans-serif", sans: true },
  calibri: { stack: "Calibri, Carlito, Arimo, Arial, sans-serif", sans: true },
  cambria: { stack: "Cambria, Caladea, Tinos, 'Times New Roman', serif", sans: false },
  georgia: { stack: "Georgia, Tinos, 'Times New Roman', serif", sans: false },
};

/** CSS font stack for a font name, with metric-compatible embedded fallbacks (Tinos, Arimo). */
export function fontStack(font: string): { stack: string; sans: boolean } {
  return FONT_STACKS[font.trim().toLowerCase()] ?? FONT_STACKS["times new roman"];
}

export function lineHeightOf(formatting: Formatting): number {
  return cssLineHeight(formatting.spacing.line_spacing);
}

/** Margins in cm with the binding allowance added to the left. */
export function pageMarginsCm(formatting: Formatting) {
  const m = formatting.page.margins_cm;
  return { top: m.top, right: m.right, bottom: m.bottom, left: Math.round((m.left + m.binding_extra_left) * 100) / 100 };
}

/** What the on-screen document takes from the layout (plain values, safe to pass to client components). */
export type ScreenLayout = {
  fontStack: string;
  lineHeight: number;
  justified: boolean;
  chapterStyle: Formatting["numbering"]["chapter_style"];
  sectionStyle: Formatting["numbering"]["section_style"];
  figures: FigureNumbering;
};

/** Figure numbering and caption placement from the template. */
export function figureNumberingOf(layout: DocumentLayout): FigureNumbering {
  const t = layout.formatting.tables_and_figures;
  return { numbering: t.caption_numbering, position: t.figure_caption_position, separator: captionSeparator(t.caption_label_style) || ":" };
}

export function screenLayout(layout: DocumentLayout): ScreenLayout {
  const f = layout.formatting;
  return {
    fontStack: fontStack(f.typography.body_font).stack,
    lineHeight: lineHeightOf(f),
    justified: f.typography.alignment === "justified",
    chapterStyle: f.numbering.chapter_style,
    sectionStyle: f.numbering.section_style,
    figures: figureNumberingOf(layout),
  };
}

export const PAGE_SIZE_CM: Record<Formatting["page"]["size"], { width: number; height: number }> = {
  A4: { width: 21, height: 29.7 },
  Letter: { width: 21.59, height: 27.94 },
};
