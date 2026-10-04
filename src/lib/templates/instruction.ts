/**
 * The user_instruction layer: the user's own words about format (the brief's document_format and a
 * document's instructions) as a template diff (formatting fields plus structure ops). The reader
 * (`instruction-ai.ts`) and the offline regex fallback here both produce this shape, and every diff goes
 * through `sanitiseDiff` (unknown keys dropped, values clamped to sane ranges) before it is used.
 * Client-safe and pure.
 */
import {
  CITATION_STYLE_NAMES,
  formattingDiffSchema,
  FRONT_TYPES,
  HEADING_LEVELS,
  KNOWN_FONTS,
  PAGE_NUMBER_POSITIONS,
  structureOpSchema,
  type FormattingDiff,
  type FrontType,
  type KnownFont,
  type StructureOp,
  type Template,
} from "./schema";

export type TemplateDiff = { formatting?: FormattingDiff; ops?: StructureOp[] };

export const EMPTY_DIFF: TemplateDiff = {};

/* ---------------------------------------------------------------- clamping */

export const LIMITS = {
  marginCm: [1.27, 5.08],
  bindingCm: [0, 2.54],
  bodyPt: [9, 14],
  headingPt: [9, 20],
  captionPt: [9, 14],
  lineSpacing: [1, 3],
  paragraphPt: [0, 24],
  indentCm: [0, 2.54],
  headingSpacePt: [0, 48],
} as const satisfies Record<string, readonly [number, number]>;

const clamp = (value: unknown, [min, max]: readonly [number, number], step = 0.01): number | undefined => {
  const n = typeof value === "string" ? Number.parseFloat(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return undefined;
  return Math.round(Math.min(max, Math.max(min, n)) / step) * step;
};
const round2 = (n: number | undefined) => (n === undefined ? undefined : Math.round(n * 100) / 100);

const FONT_ALIASES: [RegExp, KnownFont][] = [
  [/^times|^tnr$|^serif$/i, "Times New Roman"],
  [/^(arial|helvetica|sans[-\s]?serif)/i, "Arial"],
  [/^calibri/i, "Calibri"],
  [/^cambria/i, "Cambria"],
  [/^georgia/i, "Georgia"],
];

/** A known font for any reasonable spelling; undefined for fonts the renderer cannot honour. */
export function knownFont(value: unknown): KnownFont | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  return KNOWN_FONTS.find((f) => f.toLowerCase() === v.toLowerCase()) ?? FONT_ALIASES.find(([re]) => re.test(v))?.[1];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined => {
  if (typeof value !== "string") return undefined;
  return allowed.find((a) => a.toLowerCase() === value.trim().toLowerCase());
};
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Drops undefined values and empty objects, so a diff only states what was given. */
function compact<T>(value: T): T | undefined {
  if (Array.isArray(value)) return value;
  if (!isObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    const c = compact(v);
    if (c !== undefined) out[k] = c;
  }
  return Object.keys(out).length ? (out as T) : undefined;
}

function sanitiseFormatting(raw: unknown): FormattingDiff | undefined {
  if (!isObject(raw)) return undefined;
  const page = isObject(raw.page) ? raw.page : {};
  const margins = isObject(page.margins_cm) ? page.margins_cm : {};
  const typo = isObject(raw.typography) ? raw.typography : {};
  const headings = isObject(typo.headings) ? typo.headings : {};
  const spacing = isObject(raw.spacing) ? raw.spacing : {};
  const numbering = isObject(raw.numbering) ? raw.numbering : {};
  const tf = isObject(raw.tables_and_figures) ? raw.tables_and_figures : {};
  const hf = isObject(raw.header_footer) ? raw.header_footer : {};
  const citation = isObject(raw.citation) ? raw.citation : {};
  const titlePage = isObject(raw.title_page) ? raw.title_page : {};
  const margin = (v: unknown) => round2(clamp(v, LIMITS.marginCm));

  const draft = {
    page: {
      size: pick(page.size, ["A4", "Letter"] as const),
      margins_cm: {
        top: margin(margins.top),
        right: margin(margins.right),
        bottom: margin(margins.bottom),
        left: margin(margins.left),
        binding_extra_left: round2(clamp(margins.binding_extra_left, LIMITS.bindingCm)),
      },
    },
    typography: {
      body_font: knownFont(typo.body_font),
      body_size_pt: clamp(typo.body_size_pt, LIMITS.bodyPt, 0.5),
      alignment: pick(typo.alignment, ["left", "justified"] as const),
      first_line_indent_cm: round2(clamp(typo.first_line_indent_cm, LIMITS.indentCm)),
      headings: Object.fromEntries(
        HEADING_LEVELS.map((level) => {
          const h = isObject(headings[level]) ? headings[level] : {};
          return [
            level,
            {
              size_pt: clamp(h.size_pt, LIMITS.headingPt, 0.5),
              bold: bool(h.bold),
              italic: bool(h.italic),
              case: pick(h.case, ["upper", "title", "sentence"] as const),
              alignment: pick(h.alignment === "centre" ? "center" : h.alignment, ["left", "center"] as const),
              space_before_pt: clamp(h.space_before_pt, LIMITS.headingSpacePt, 1),
              space_after_pt: clamp(h.space_after_pt, LIMITS.headingSpacePt, 1),
              page_break_before: bool(h.page_break_before),
            },
          ];
        }),
      ),
    },
    spacing: {
      line_spacing: clamp(spacing.line_spacing, LIMITS.lineSpacing),
      paragraph_after_pt: clamp(spacing.paragraph_after_pt, LIMITS.paragraphPt, 1),
      block_quote_line_spacing: clamp(spacing.block_quote_line_spacing, LIMITS.lineSpacing),
      reference_line_spacing: clamp(spacing.reference_line_spacing, LIMITS.lineSpacing),
    },
    numbering: {
      front_matter_pages: pick(numbering.front_matter_pages, ["lower-roman", "none"] as const),
      page_number_position: pick(numbering.page_number_position, PAGE_NUMBER_POSITIONS),
      chapter_style: pick(numbering.chapter_style, ["CHAPTER ONE", "CHAPTER 1", "1"] as const),
      section_style: pick(numbering.section_style, ["1.1", "1.1.1", "none"] as const),
      restart_page_numbers_at_chapter_one: bool(numbering.restart_page_numbers_at_chapter_one),
    },
    tables_and_figures: {
      table_caption_position: pick(tf.table_caption_position, ["above", "below"] as const),
      figure_caption_position: pick(tf.figure_caption_position, ["above", "below"] as const),
      caption_numbering: pick(tf.caption_numbering, ["chapter-based", "sequential"] as const),
      caption_label_style: str(tf.caption_label_style, 30),
      caption_font_size_pt: clamp(tf.caption_font_size_pt, LIMITS.captionPt, 0.5),
    },
    header_footer: {
      header_text: hf.header_text === null ? null : str(hf.header_text, 120),
      footer_text: hf.footer_text === null ? null : str(hf.footer_text, 120),
    },
    citation: {
      style: pick(citation.style, CITATION_STYLE_NAMES),
      edition: citation.edition === null ? null : str(citation.edition, 20),
      in_text_format: pick(citation.in_text_format, ["author-date", "numeric", "footnote"] as const),
      reference_list_title: str(citation.reference_list_title, 60),
      hanging_indent: bool(citation.hanging_indent),
      sort_order: pick(citation.sort_order, ["alphabetical", "order-of-appearance"] as const),
    },
    title_page: { blocks: Array.isArray(titlePage.blocks) ? titlePage.blocks : undefined },
    language: typeof raw.language === "string" && /^[a-z]{2,3}(-[A-Z]{2})?$/.test(raw.language) ? raw.language : undefined,
  };
  const compacted = compact(draft);
  if (!compacted) return undefined;
  const parsed = formattingDiffSchema.safeParse(compacted);
  if (parsed.success) return parsed.data;
  // Drop only the failing groups (e.g. malformed title page blocks) and keep the rest.
  const keep: Record<string, unknown> = { ...compacted };
  for (const issue of parsed.error.issues) delete keep[String(issue.path[0])];
  const retry = formattingDiffSchema.safeParse(keep);
  return retry.success && Object.keys(retry.data).length ? retry.data : undefined;
}

/** Every value checked and clamped; anything unknown or invalid is dropped, never thrown. */
export function sanitiseDiff(raw: unknown): TemplateDiff {
  if (!isObject(raw)) return {};
  const formatting = sanitiseFormatting(raw.formatting);
  const rawOps = Array.isArray(raw.ops) ? raw.ops : isObject(raw.structure) && Array.isArray(raw.structure.ops) ? raw.structure.ops : [];
  const ops = rawOps
    .slice(0, 30)
    .map((op) => structureOpSchema.safeParse(op))
    .filter((r) => r.success)
    .map((r) => r.data);
  return { ...(formatting ? { formatting } : {}), ...(ops.length ? { ops } : {}) };
}

export function isEmptyDiff(diff: TemplateDiff): boolean {
  return !diff.formatting && !diff.ops?.length;
}

/* ---------------------------------------------------------------- the layer */

export function instructionTemplate(diff: TemplateDiff, parentId: string, index: number): Template {
  return {
    template_id: `${parentId}.user_instruction.${index}`,
    version: { label: "user", effective_year: 2026 },
    layer: "user_instruction",
    scope: {},
    extends: parentId,
    status: "validated",
    structure: diff.ops?.length ? { ops: diff.ops } : undefined,
    formatting: diff.formatting,
  };
}

/** Per-document instructions count as format text only when they mention layout. */
const FORMAT_HINT =
  /\b(format(?:ted|ting)?|fonts?|spacing|spaced|margins?|a4|letter|page|pages|dedication|abstract|acknowledge?ments?|certification|approval|declaration|contents|preliminary|justif\w*|times|arial|calibri|cambria|georgia|numbering|numbered|bibliography|roman)\b/i;

export function mentionsFormat(text: string | null | undefined): boolean {
  return Boolean(text?.trim()) && FORMAT_HINT.test(text!);
}

/** The texts that become instruction layers, in priority order: the project's format, then this document's. */
export function instructionTexts(documentFormat: string | null | undefined, instructions: string | null | undefined): string[] {
  const out: string[] = [];
  if (documentFormat?.trim()) out.push(documentFormat.trim());
  if (mentionsFormat(instructions)) out.push(instructions!.trim());
  return out;
}

/** Cache key for one format text (FNV-1a over normalised text, versioned with the reader prompt). */
export function formatTextHash(text: string, version = "v1"): string {
  const normalised = `${version}:${text.replace(/\s+/g, " ").trim().toLowerCase()}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalised.length; i++) {
    hash ^= normalised.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/* ---------------------------------------------------------------- regex fallback */

/** Front page words; ids equal the front item type in the template library. */
const PAGE_WORDS: [FrontType, RegExp][] = [
  ["title_page", /title\s*page|cover\s*page/],
  ["declaration", /declaration/],
  ["certification", /certification|certificate/],
  ["approval_page", /approval/],
  ["dedication", /dedication/],
  ["acknowledgement", /acknowledge?ments?/],
  ["abstract", /abstract/],
  ["table_of_contents", /(table\s+of\s+)?contents|toc\b/],
  ["list_of_tables", /list\s+of\s+tables/],
  ["list_of_figures", /list\s+of\s+figures/],
  ["list_of_abbreviations", /list\s+of\s+abbreviations|abbreviations/],
];

/** Pages a user may ask to add, with where they go. */
const ADDABLE: Partial<Record<FrontType, string>> = {
  declaration: "title_page",
  approval_page: "certification",
  list_of_abbreviations: "list_of_figures",
};

const NEGATION = /\b(?:no|without|exclude|excluding|omit|remove|skip|drop|don'?t\s+(?:include|add|need)|do\s+not\s+(?:include|add|need)|not\s+needed)\b/;
const INCLUSION = /\b(?:include|including|add|with|needs?|requires?|plus)\b/;

const toCm = (value: number, unit: string) => (unit.startsWith("c") ? value : unit.startsWith("m") ? value / 10 : value * 2.54);
const marginCm = (value: number, unit: string) => round2(clamp(toCm(value, unit), LIMITS.marginCm))!;

/**
 * Offline reading of format text (used when the reader is unavailable or fails): page size, font, size,
 * line spacing, margins, alignment, page number position, reference list title, citation style, and
 * preliminary pages to leave out or add. Produces the same diff shape as the reader.
 */
export function parseFormatText(text: string): TemplateDiff {
  const t = text.toLowerCase();
  const f: Record<string, Record<string, unknown>> = {};
  const set = (group: string, key: string, value: unknown) => ((f[group] ??= {})[key] = value);

  if (/\ba4\b/.test(t)) set("page", "size", "A4");
  else if (/\b(us\s+)?letter\b/.test(t)) set("page", "size", "Letter");

  const font = t.match(/\b(times(?:\s+new\s+roman)?|arial|helvetica|calibri|cambria|georgia|sans[-\s]?serif)\b/);
  if (font) set("typography", "body_font", knownFont(font[1]));

  const size = t.match(/\b(1[0-4]|9)\s*(?:pt|point|-point)\b/) ?? t.match(/font\s*size\s*(?:of\s*)?(1[0-4]|9)\b/) ?? t.match(/\b(?:times(?:\s+new\s+roman)?|arial|calibri|cambria|georgia)\s*,?\s*(1[0-4]|9)\b/);
  if (size) set("typography", "body_size_pt", Number(size[1]));

  if (/\bsingle[-\s]*(?:line\s*)?spac|\b1(?:\.0)?\s*(?:line\s*)?spac|line\s*spacing\s*(?:of\s*)?1(?:\.0)?\b(?!\.\d)/.test(t)) set("spacing", "line_spacing", 1);
  else if (/\b1\.15\b/.test(t)) set("spacing", "line_spacing", 1.15);
  else if (/\b1\.5\b(?!\s*(?:in\b|inch|cm|mm|"))|one\s+and\s+(?:a\s+)?half/.test(t)) set("spacing", "line_spacing", 1.5);
  else if (/\bdouble\b|\b2(?:\.0)?\s*(?:line\s*)?spac/.test(t)) set("spacing", "line_spacing", 2);

  const margins: Record<string, number> = {};
  const sideBefore = (index: number) => /(top|right|bottom|left)\s*$/.test(t.slice(Math.max(0, index - 8), index));
  const all = [
    ...t.matchAll(/margins?\s*(?:of|:|=|are|is|should\s+be)?\s*(\d+(?:\.\d+)?)\s*(in(?:ch(?:es)?)?|"|cm|mm)/g),
    ...t.matchAll(/(\d+(?:\.\d+)?)\s*(in(?:ch(?:es)?)?|"|cm|mm)\s*margins?/g),
  ].find((m) => !sideBefore(m.index ?? 0) && !/^\s*(?:on\s+the\s+)?(top|right|bottom|left)/.test(t.slice((m.index ?? 0) + m[0].length)));
  if (all) {
    const m = marginCm(Number(all[1]), all[2]);
    Object.assign(margins, { top: m, right: m, bottom: m, left: m });
  }
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const one =
      t.match(new RegExp(`${side}\\s*(?:margin)?\\s*(?:of|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*(in(?:ch(?:es)?)?|"|cm|mm)`)) ??
      t.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(in(?:ch(?:es)?)?|"|cm|mm)\\s*(?:on\\s+the\\s+)?${side}`));
    if (one) margins[side] = marginCm(Number(one[1]), one[2]);
  }
  if (Object.keys(margins).length) set("page", "margins_cm", margins);

  if (/\b(left[-\s]aligned|align(?:ed)?\s+(?:to\s+the\s+)?left|ragged\s+right|not\s+justified)\b/.test(t)) set("typography", "alignment", "left");
  else if (/\bjustif(?:y|ied|ication)\b/.test(t)) set("typography", "alignment", "justified");

  const position = t.match(/page\s+numbers?\s+(?:at\s+|on\s+)?(?:the\s+)?(bottom|top)[-\s]*(right|centre|center|middle)/);
  if (position) set("numbering", "page_number_position", `${position[1]}-${position[2] === "right" ? "right" : "center"}`);

  if (/\bbibliography\b/.test(t) && !NEGATION.test(t.match(/[^.;\n]*bibliography[^.;\n]*/)?.[0] ?? "")) set("citation", "reference_list_title", "BIBLIOGRAPHY");
  if (/\bharvard\b/.test(t)) Object.assign((f.citation ??= {}), { style: "Harvard", edition: null });
  else if (/\bapa\b/.test(t)) Object.assign((f.citation ??= {}), { style: "APA", edition: "7th" });

  const ops: StructureOp[] = [];
  const removed = new Set<FrontType>();
  for (const clause of t.split(/[.;\n]|,(?=\s*(?:no|without|but|and\s+no)\b)/)) {
    const negated = NEGATION.test(clause);
    for (const [page, re] of PAGE_WORDS) {
      if (!re.test(clause)) continue;
      if (negated) {
        removed.add(page);
        if (page === "title_page") removed.add("cover_page");
      } else if (INCLUSION.test(clause) && ADDABLE[page]) {
        ops.push({ op: "add", zone: "front_matter", position: { after_id: ADDABLE[page] }, value: { id: page, type: page, requirement: "required" } });
      }
    }
  }
  if (/\bno\s+(?:preliminary|front)\s+(?:pages|matter)\b/.test(t)) {
    for (const page of FRONT_TYPES) if (page !== "title_page" && page !== "cover_page" && page !== "custom") removed.add(page);
  }
  for (const page of removed) ops.push({ op: "remove", target_id: page });

  return sanitiseDiff({ formatting: f, ops });
}
