/**
 * Academic template model (stage 1): a trimmed, stricter version of the "Academic Template Schema" spec.
 * One template is one node in an inheritance tree (`extends`). `structure` says WHAT a document contains
 * and is edited by children through `structure.ops`; `formatting` says HOW it looks and is deep-merged
 * field by field. `provenance` is internal and never needed for rendering. Lengths are in centimetres
 * throughout; the renderer converts. Client-safe.
 */
import { z } from "zod";

/** Resolution priority, lowest first: a later layer overrides an earlier one. */
export const LAYERS = [
  "general_academic",
  "country",
  "institution",
  "faculty",
  "department",
  "programme",
  "user_upload",
  "user_instruction",
] as const;
export type Layer = (typeof LAYERS)[number];

export const DOCUMENT_TYPES = [
  "project",
  "thesis",
  "dissertation",
  "literature_review",
  "seminar_paper",
  "essay",
  "research_proposal",
  "journal_article",
  "conference_paper",
  "technical_report",
  "case_study",
  "siwes_report",
  "capstone",
  "presentation",
  "other",
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const ACADEMIC_LEVELS = ["undergraduate", "nd", "hnd", "pgd", "masters", "mphil", "phd"] as const;
export const TEMPLATE_STATUSES = ["draft", "needs_review", "validated", "deprecated"] as const;
export const REQUIREMENTS = ["required", "common", "optional"] as const;
export type Requirement = (typeof REQUIREMENTS)[number];
export const CONTENT_SOURCES = ["ai_generated", "user_upload", "user_upload_or_ai"] as const;
export type ContentSource = (typeof CONTENT_SOURCES)[number];
export const ZONES = ["front_matter", "body", "back_matter"] as const;
export type Zone = (typeof ZONES)[number];

export const FRONT_TYPES = [
  "cover_page",
  "title_page",
  "declaration",
  "certification",
  "approval_page",
  "dedication",
  "acknowledgement",
  "abstract",
  "table_of_contents",
  "list_of_tables",
  "list_of_figures",
  "list_of_abbreviations",
  "list_of_appendices",
  "custom",
] as const;
export type FrontType = (typeof FRONT_TYPES)[number];

export const BACK_TYPES = ["references", "bibliography", "appendices", "index", "custom"] as const;
export type BackType = (typeof BACK_TYPES)[number];

/** Stable ids: lower-case letters, digits, "-" and "_" (e.g. "ch3-design", "table_of_contents"). */
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, "Use a short lower-case id");
const text = (max: number) => z.string().trim().min(1).max(max);
const note = z.string().max(2000);

export const uploadRequestSchema = z.strictObject({
  prompt: text(500),
  accepted_formats: z.array(z.enum(["docx", "pdf", "txt", "xlsx", "csv", "png", "jpg", "sav"])).max(10).optional(),
  blocking: z.boolean().optional(),
  depends_on_for_next: z.array(id).max(20).optional(),
  ai_role: z.enum(["format_only", "review_and_suggest", "language_polish", "restructure_to_template"]).optional(),
  checks: z
    .array(
      z.enum(["required_sections_present", "section_order_matches", "tables_figures_captioned", "citations_match_reference_list", "objectives_addressed"]),
    )
    .max(10)
    .optional(),
  allow_skip: z.boolean().optional(),
});
export type UploadRequest = z.infer<typeof uploadRequestSchema>;

const wordRange = z
  .tuple([z.number().int().min(0).max(100_000), z.number().int().min(0).max(100_000)])
  .refine(([a, b]) => a <= b, "The first number must not exceed the second");

export const frontItemSchema = z.strictObject({
  id,
  type: z.enum(FRONT_TYPES),
  title: text(120).optional(),
  requirement: z.enum(REQUIREMENTS),
  counts_toward_page_numbering: z.boolean().optional(),
  abstract_word_limit: z.number().int().min(50).max(2000).optional(),
  /** Abstract only: print a "Keywords:" line under the abstract. */
  abstract_keywords: z.boolean().optional(),
  content_hint: text(500).optional(),
  generate_from: z.enum(["headings", "table_captions", "figure_captions", "user_input", "ai_writer"]).optional(),
  /** Certification, approval and declaration pages: the page's own wording, with {title} {name} {regno} {department} {faculty} {institution} {programme} {supervisor} filled from the student's details. */
  text: text(1200).optional(),
  /** Those pages' signature lines, in order. Absent: the page's usual lines. */
  sign_off: z.array(z.enum(["student", "supervisor", "hod", "dean", "external"])).max(6).optional(),
});
export type FrontItem = z.infer<typeof frontItemSchema>;

export type Section = {
  id: string;
  title: string;
  requirement?: Requirement;
  content_hint?: string;
  content_source?: ContentSource;
  upload_request?: UploadRequest;
  word_range?: [number, number];
  applies_when?: { study_type?: string[] };
  children?: Section[];
};

export const sectionSchema: z.ZodType<Section> = z.lazy(() =>
  z.strictObject({
    id,
    title: text(200),
    requirement: z.enum(REQUIREMENTS).optional(),
    content_hint: text(500).optional(),
    content_source: z.enum(CONTENT_SOURCES).optional(),
    upload_request: uploadRequestSchema.optional(),
    word_range: wordRange.optional(),
    applies_when: z.strictObject({ study_type: z.array(text(40)).max(10).optional() }).optional(),
    children: z.array(sectionSchema).max(40).optional(),
  }),
);

export const chapterSchema = z.strictObject({
  id,
  title: text(200),
  requirement: z.enum(REQUIREMENTS).optional(),
  purpose: text(300).optional(),
  content_source: z.enum(CONTENT_SOURCES).optional(),
  upload_request: uploadRequestSchema.optional(),
  /** Shown at the top of the chapter when the AI writes it without the student's own material. */
  ai_label: text(120).optional(),
  word_range: wordRange.optional(),
  sections: z.array(sectionSchema).max(40),
});
export type Chapter = z.infer<typeof chapterSchema>;

export const backItemSchema = z.strictObject({
  id,
  type: z.enum(BACK_TYPES),
  title: text(120).optional(),
  requirement: z.enum(REQUIREMENTS),
  appendix_label_style: z.enum(["Appendix A", "Appendix I", "Appendix 1"]).optional(),
});
export type BackItem = z.infer<typeof backItemSchema>;

const position = z
  .strictObject({ after_id: id.optional(), before_id: id.optional(), index: z.number().int().min(0).max(200).optional() })
  .refine((p) => [p.after_id, p.before_id, p.index].filter((v) => v !== undefined).length <= 1, "Give one of after_id, before_id or index");

/**
 * Inheritance edits applied in order to the parent's structure. `value` is checked against the item type
 * of the container it lands in when the op is applied (front item, chapter, section or back item).
 */
export const structureOpSchema = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("add"),
    zone: z.enum(ZONES),
    parent_id: id.nullable().optional(),
    position: position.optional(),
    value: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({ op: z.literal("remove"), target_id: id }),
  z.strictObject({ op: z.literal("replace"), target_id: id, value: z.record(z.string(), z.unknown()) }),
  z.strictObject({
    op: z.literal("move"),
    target_id: id,
    zone: z.enum(ZONES).optional(),
    parent_id: id.nullable().optional(),
    position: position.optional(),
  }),
  z.strictObject({ op: z.literal("set_requirement"), target_id: id, requirement: z.enum(REQUIREMENTS) }),
  z.strictObject({
    op: z.literal("set_content_source"),
    target_id: id,
    content_source: z.enum(CONTENT_SOURCES),
    upload_request: uploadRequestSchema.optional(),
  }),
]);
export type StructureOp = z.infer<typeof structureOpSchema>;

export const structureSchema = z.strictObject({
  front_matter: z.array(frontItemSchema).max(30).optional(),
  body: z.array(chapterSchema).max(30).optional(),
  back_matter: z.array(backItemSchema).max(20).optional(),
  ops: z.array(structureOpSchema).max(60).optional(),
});
export type Structure = z.infer<typeof structureSchema>;

/* ---------------------------------------------------------------- formatting */

/** Fonts the renderer knows; anything else falls back to Times New Roman. */
export const KNOWN_FONTS = ["Times New Roman", "Arial", "Calibri", "Cambria", "Georgia"] as const;
export type KnownFont = (typeof KNOWN_FONTS)[number];

const cm = z.number().min(0).max(10);
const pt = (min: number, max: number) => z.number().min(min).max(max);

export const headingStyleSchema = z.strictObject({
  size_pt: pt(8, 28),
  bold: z.boolean(),
  italic: z.boolean(),
  /** "sentence" keeps the text as written. */
  case: z.enum(["upper", "title", "sentence"]),
  alignment: z.enum(["left", "center"]),
  space_before_pt: pt(0, 72),
  space_after_pt: pt(0, 72),
  page_break_before: z.boolean(),
});
export type HeadingStyle = z.infer<typeof headingStyleSchema>;

export const HEADING_LEVELS = ["chapter_title", "h1", "h2", "h3", "h4"] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];

export const TITLE_FIELDS = [
  "title",
  "author",
  "matric_no",
  /** "A Literature review submitted to the" (IT report: the SIWES lead, organisation and period). */
  "submission_statement",
  /** "In partial fulfilment of the requirements for the award of …". */
  "degree_statement",
  "department",
  "faculty",
  "institution",
  "logo",
  "supervisor",
  /** Course code and title, entered by the student (never prefilled). */
  "course_code",
  "course_title",
  "month_year",
  /** Academic session, e.g. "2025/2026 Session". */
  "session_year",
  "custom_text",
] as const;
export type TitleField = (typeof TITLE_FIELDS)[number];

export const titleBlockSchema = z.strictObject({
  field: z.enum(TITLE_FIELDS),
  text: text(400).optional(),
  /** Printed before the value on one line ("SUPERVISOR: "); for fields that carry a single value. */
  label: z.string().max(60).optional(),
  case: z.enum(["upper", "title", "as-entered"]).optional(),
  bold: z.boolean().optional(),
  size_pt: pt(8, 28).optional(),
  /** 24 pt or more also ends a visual group: groups are spread down the page. */
  spacing_after_pt: pt(0, 144).optional(),
});
export type TitleBlock = z.infer<typeof titleBlockSchema>;

export const CHAPTER_STYLES = ["CHAPTER ONE", "CHAPTER 1", "1"] as const;
export type ChapterStyle = (typeof CHAPTER_STYLES)[number];
export const SECTION_STYLES = ["1.1", "1.1.1", "none"] as const;
export type SectionStyle = (typeof SECTION_STYLES)[number];
export const PAGE_NUMBER_POSITIONS = ["bottom-center", "bottom-right", "top-right", "top-center"] as const;
export type PageNumberPosition = (typeof PAGE_NUMBER_POSITIONS)[number];
export const CITATION_STYLE_NAMES = ["APA", "Harvard", "MLA", "Chicago", "IEEE", "Vancouver", "OSCOLA", "other"] as const;

const marginsShape = { top: cm, right: cm, bottom: cm, left: cm, binding_extra_left: cm };

const groups = {
  page: z.strictObject({ size: z.enum(["A4", "Letter"]), margins_cm: z.strictObject(marginsShape) }),
  typography: z.strictObject({
    body_font: text(60),
    body_size_pt: pt(8, 16),
    alignment: z.enum(["left", "justified"]),
    first_line_indent_cm: cm,
    headings: z.strictObject({
      chapter_title: headingStyleSchema,
      h1: headingStyleSchema,
      h2: headingStyleSchema,
      h3: headingStyleSchema,
      h4: headingStyleSchema,
    } satisfies Record<HeadingLevel, unknown>),
  }),
  spacing: z.strictObject({
    /** Word-style line spacing (1, 1.15, 1.5, 2); see `cssLineHeight`. */
    line_spacing: z.number().min(1).max(3),
    paragraph_after_pt: pt(0, 36),
    block_quote_line_spacing: z.number().min(1).max(3),
    reference_line_spacing: z.number().min(1).max(3),
  }),
  numbering: z.strictObject({
    front_matter_pages: z.enum(["lower-roman", "none"]),
    body_pages: z.enum(["arabic"]),
    page_number_position: z.enum(PAGE_NUMBER_POSITIONS),
    chapter_style: z.enum(CHAPTER_STYLES),
    section_style: z.enum(SECTION_STYLES),
    restart_page_numbers_at_chapter_one: z.boolean(),
    /** The level under "1.1.1": "roman" prints (i), (ii) before those headings. Absent: none. */
    fourth_level: z.enum(["roman", "none"]).optional(),
    /** "1." instead of "1" before a top-level section heading. */
    top_level_period: z.boolean().optional(),
    /** The contents page lists three heading levels from the title page, each with its page from the real pagination. */
    toc_page_numbers: z.boolean().optional(),
  }),
  tables_and_figures: z.strictObject({
    table_caption_position: z.enum(["above", "below"]),
    figure_caption_position: z.enum(["above", "below"]),
    caption_numbering: z.enum(["chapter-based", "sequential"]),
    /** e.g. "Table 4.1:"; the character after the number is the separator printed after caption numbers. */
    caption_label_style: text(30),
    caption_font_size_pt: pt(8, 16),
    /** "three-line": rules above and below the column headings and at the foot, no vertical lines. Absent: a full grid. */
    table_style: z.enum(["grid", "three-line"]).optional(),
    /** Table caption alignment; absent: centred. */
    table_caption_align: z.enum(["left", "center"]).optional(),
    /** Each table starts on its own page. */
    table_on_own_page: z.boolean().optional(),
  }),
  header_footer: z.strictObject({ header_text: z.string().max(120).nullable(), footer_text: z.string().max(120).nullable() }),
  citation: z.strictObject({
    style: z.enum(CITATION_STYLE_NAMES),
    edition: z.string().max(20).nullable(),
    in_text_format: z.enum(["author-date", "numeric", "footnote"]),
    reference_list_title: text(60),
    hanging_indent: z.boolean(),
    /** Hanging indent of reference entries in cm; absent: 1.27. */
    hanging_indent_cm: cm.optional(),
    sort_order: z.enum(["alphabetical", "order-of-appearance"]),
  }),
  title_page: z.strictObject({ blocks: z.array(titleBlockSchema).max(30) }),
};

/** A complete formatting block: what a resolved template always has. */
export const formattingSchema = z.strictObject({
  ...groups,
  /** BCP 47 tag of the spelling convention, e.g. "en-GB". */
  language: z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/),
});
export type Formatting = z.infer<typeof formattingSchema>;

const headingDiffSchema = headingStyleSchema.partial();

/** What a child layer may state: any subset, field by field (arrays replace). */
export const formattingDiffSchema = z.strictObject({
  page: z.strictObject({ size: groups.page.shape.size.optional(), margins_cm: z.strictObject(marginsShape).partial().optional() }).optional(),
  typography: z
    .strictObject({
      ...groups.typography.partial().shape,
      headings: z
        .strictObject({
          chapter_title: headingDiffSchema.optional(),
          h1: headingDiffSchema.optional(),
          h2: headingDiffSchema.optional(),
          h3: headingDiffSchema.optional(),
          h4: headingDiffSchema.optional(),
        } satisfies Record<HeadingLevel, unknown>)
        .optional(),
    })
    .optional(),
  spacing: groups.spacing.partial().optional(),
  numbering: groups.numbering.partial().optional(),
  tables_and_figures: groups.tables_and_figures.partial().optional(),
  header_footer: groups.header_footer.partial().optional(),
  citation: groups.citation.partial().optional(),
  title_page: groups.title_page.partial().optional(),
  language: formattingSchema.shape.language.optional(),
});
export type FormattingDiff = z.infer<typeof formattingDiffSchema>;

/* ---------------------------------------------------------------- provenance */

export const provenanceSchema = z.strictObject({
  evidence_level: z.enum([
    "official_institutional_guideline",
    "official_department_guideline",
    "consistent_institutional_documents",
    "consistent_departmental_works",
    "individual_document",
    "general_convention",
    "manually_curated",
  ]),
  sources: z
    .array(
      z.strictObject({
        type: z.enum(["official_guideline", "department_guideline", "repository_document", "user_upload", "manual_curation", "supervisor_feedback"]),
        reference: text(500),
        title: text(300).optional(),
        institution: text(200).optional(),
        year: z.number().int().optional(),
        license: z.string().nullable().optional(),
        reuse_status: z.enum(["pattern_extraction_allowed", "reference_only", "unknown", "not_allowed"]).optional(),
        contributes: z.array(z.enum(["structure", "formatting", "citation"])).optional(),
      }),
    )
    .max(100)
    .optional(),
  confidence: z
    .strictObject({
      score: z.number().min(0).max(1),
      field_confidence: z
        .strictObject({ structure: z.number().min(0).max(1).optional(), formatting: z.number().min(0).max(1).optional(), citation: z.number().min(0).max(1).optional() })
        .optional(),
    })
    .optional(),
  validation: z
    .strictObject({
      reviewed_by: z.string().nullable().optional(),
      reviewed_at: z.string().nullable().optional(),
      review_notes: z.string().nullable().optional(),
    })
    .optional(),
});
export type Provenance = z.infer<typeof provenanceSchema>;

/* ---------------------------------------------------------------- template */

export const templateSchema = z.strictObject({
  /** Free-text curator notes; never rendered. */
  _note: note.optional(),
  notes: note.optional(),
  template_id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,127}$/),
  version: z.strictObject({
    label: text(20),
    effective_year: z.number().int().min(2000).max(2200),
    supersedes: z.string().nullable().optional(),
    changes_from_previous: z.array(text(300)).max(30).optional(),
  }),
  layer: z.enum(LAYERS),
  scope: z.strictObject({
    country: z.string().regex(/^[A-Z]{2}$/).optional(),
    institution_id: text(80).optional(),
    faculty_id: text(80).optional(),
    department_id: text(80).optional(),
    programme_id: text(80).optional(),
    academic_level: z.enum(ACADEMIC_LEVELS).optional(),
    document_type: z.enum(DOCUMENT_TYPES).optional(),
  }),
  extends: z.string().nullable(),
  status: z.enum(TEMPLATE_STATUSES),
  structure: structureSchema.optional(),
  formatting: formattingDiffSchema.optional(),
  provenance: provenanceSchema.optional(),
});
export type Template = z.infer<typeof templateSchema>;

/** A template after resolution: complete formatting, structure without ops. */
export type ResolvedTemplate = {
  template_id: string;
  /** Ids of the chain, root first. */
  chain: string[];
  layer: Layer;
  scope: Template["scope"];
  structure: { front_matter: FrontItem[]; body: Chapter[]; back_matter: BackItem[] };
  formatting: Formatting;
};

/* ---------------------------------------------------------------- spacing */

/**
 * Word-style line spacing to CSS `line-height`, chosen to match how exports have always looked:
 *
 * | Word setting | CSS line-height |
 * | ------------ | --------------- |
 * | 1 (single)   | 1.15            |
 * | 1.15         | 1.3             |
 * | 1.5          | 1.5             |
 * | 2 (double)   | 2               |
 * | 3 (maximum)  | 3               |
 *
 * Values in between are interpolated linearly.
 */
export const LINE_SPACING_CSS: readonly (readonly [number, number])[] = [
  [1, 1.15],
  [1.15, 1.3],
  [1.5, 1.5],
  [2, 2],
  [3, 3],
];

export function cssLineHeight(lineSpacing: number): number {
  const table = LINE_SPACING_CSS;
  const value = Math.min(table[table.length - 1][0], Math.max(table[0][0], Number.isFinite(lineSpacing) ? lineSpacing : 1.5));
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    const [x0, y0] = table[i - 1];
    if (value <= x1) return Math.round((y0 + ((value - x0) / (x1 - x0)) * (y1 - y0)) * 1000) / 1000;
  }
  return table[table.length - 1][1];
}
