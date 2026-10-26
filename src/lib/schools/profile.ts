/**
 * School profile registry (client-safe). One entry per school id; each holds, per document type, the rules that
 * differ from the default: body structure, preliminary pages, formatting (a `FormattingDiff` layered over the
 * template), citation and reference style ids, abstract rules and the source-count target. A missing document
 * type, or an unknown school id, means the default behaviour. To add a school, add an entry to `PROFILES`; no new
 * code path is needed. The profile becomes a template layer (see `templates/school-layer.ts`), so a student's own
 * outline or format guide, which come after it, still win.
 */
import type { Chapter, FormattingDiff, HeadingStyle, StructureOp, TitleBlock } from "@/lib/templates/schema";
import { normaliseWorkType } from "@/lib/work-types";

export type ProfileDocType = "seminar-paper" | "research-project" | "it-report";

export type SchoolSection = { title: string; hint?: string };

export type SchoolChapter = {
  title: string;
  words: [number, number];
  /** At most 300 characters (the template schema's limit). */
  purpose: string;
  sections?: SchoolSection[];
  /** Printed as a bare heading ("CONCLUSION"), not "Chapter N: ...", and written without citations. */
  unnumbered?: boolean;
};

export type AbstractRules = { words: [number, number]; paragraphs: 1 };

/** Structural rules the format checker enforces for a school and document type. */
export type FormatRules = {
  /** Headings carry no typed decimal numbers (1.1, 2.1.1). */
  noDecimalHeadings?: boolean;
  /** Titles of the top-level sections, in the order they must appear (case-insensitive; other sections may sit between). */
  sectionOrder?: string[];
};

/** What a school changes for one document type. Every field is optional: absent means the default. */
export type DocTypeProfile = {
  /** Replaces the default body: chapter data, or a function of the default chapters (to keep their uploads and ids). */
  body?: SchoolChapter[] | ((base: Chapter[]) => Chapter[]);
  /** Structure edits to the preliminary pages; an op whose target the document does not have is skipped. */
  frontOps?: StructureOp[];
  /** Layered over the resolved template's formatting (margins, spacing, headings, page numbers, citation, title page). */
  formatting?: FormattingDiff;
  /** Ids of data-driven citation and reference styles (rendered by the citation renderer). */
  citationStyle?: string;
  referenceStyle?: string;
  abstract?: AbstractRules;
  rules?: FormatRules;
  /** Target number of cited sources; default is one per body page. */
  sourceTarget?: [number, number];
  /** One line for the writing prompts: what this school's document must be. */
  voice?: string;
};

export type SchoolProfile = { id: string; name: string; docTypes: Partial<Record<ProfileDocType, DocTypeProfile>> };

/** The default entry: today's behaviour exactly, so it carries no overrides. */
export const DEFAULT_PROFILE: SchoolProfile = { id: "default", name: "Default", docTypes: {} };

/* ---------------------------------------------------------------- Unizik */

const heading = (bold: boolean, kase: HeadingStyle["case"], alignment: HeadingStyle["alignment"], pageBreak = false): HeadingStyle => ({
  size_pt: 12,
  bold,
  italic: false,
  case: kase,
  alignment,
  space_before_pt: 0,
  space_after_pt: 0,
  page_break_before: pageBreak,
});

/**
 * Unizik harmonized undergraduate format (2025/2026): A4, 1.5 line spacing everywhere with no extra gap between
 * paragraphs, first line indented 12.5 mm, margins left 2.5, right 2.0, top 2.5, bottom 2.0 cm, the default font.
 * Headings are bold and never underlined: section CAPITALS centred on a new page; subsection CAPITALS left;
 * sub-subsection Title Case left; the next level (i), (ii) in sentence case, not bold.
 */
const UNIZIK_FORMATTING: FormattingDiff = {
  page: { size: "A4", margins_cm: { top: 2.5, right: 2, bottom: 2, left: 2.5, binding_extra_left: 0 } },
  typography: {
    first_line_indent_cm: 1.25,
    headings: {
      chapter_title: heading(true, "upper", "center", true),
      h1: heading(true, "upper", "center", true),
      h2: heading(true, "upper", "left"),
      h3: heading(true, "title", "left"),
      h4: heading(false, "sentence", "left"),
    },
  },
  spacing: { line_spacing: 1.5, paragraph_after_pt: 0, block_quote_line_spacing: 1.5, reference_line_spacing: 1.5 },
  numbering: {
    front_matter_pages: "lower-roman",
    page_number_position: "bottom-center",
    restart_page_numbers_at_chapter_one: true,
    fourth_level: "roman",
    toc_page_numbers: true,
  },
  tables_and_figures: {
    table_caption_position: "above",
    figure_caption_position: "below",
    caption_numbering: "sequential",
    caption_label_style: "Table 1:",
    table_style: "three-line",
    table_caption_align: "left",
    table_on_own_page: true,
  },
  citation: { style: "other", in_text_format: "author-date", reference_list_title: "REFERENCES", hanging_indent: true, hanging_indent_cm: 2, sort_order: "alphabetical" },
};

const GROUP = 24;
const centred = (block: TitleBlock): TitleBlock => ({ bold: true, ...block });

const UNIZIK_NAME = "NNAMDI AZIKIWE UNIVERSITY, AWKA.";

/** Seminar paper title page: all capitals, centred; the bottom-right corner is left free for the supervisor's signature. */
const SEMINAR_TITLE_PAGE: TitleBlock[] = [
  centred({ field: "custom_text", text: UNIZIK_NAME }),
  centred({ field: "faculty" }),
  centred({ field: "department" }),
  centred({ field: "course_code", label: "COURSE CODE: " }),
  centred({ field: "course_title", label: "COURSE TITLE: " }),
  centred({ field: "title", label: "TOPIC: ", spacing_after_pt: GROUP }),
  centred({ field: "custom_text", text: "BY" }),
  centred({ field: "author" }),
  centred({ field: "matric_no", label: "REGISTRATION NUMBER: " }),
  centred({ field: "supervisor", label: "SUPERVISOR: ", spacing_after_pt: GROUP }),
  centred({ field: "month_year" }),
];

/** Research project title page: title, BY, name, registration number, the submission statement, month and year at the foot. */
const PROJECT_TITLE_PAGE: TitleBlock[] = [
  centred({ field: "title", spacing_after_pt: GROUP }),
  centred({ field: "custom_text", text: "BY" }),
  centred({ field: "author" }),
  centred({ field: "matric_no", label: "REGISTRATION NUMBER: ", spacing_after_pt: GROUP }),
  centred({
    field: "custom_text",
    text: "A RESEARCH PROJECT SUBMITTED TO THE DEPARTMENT OF {department}, FACULTY OF {faculty}, IN PARTIAL FULFILLMENT OF THE REQUIREMENTS FOR THE AWARD OF BACHELOR OF SCIENCE DEGREE (BSc.) IN {programme}",
    spacing_after_pt: GROUP,
  }),
  centred({ field: "month_year" }),
];

const CERTIFICATION_TEXT =
  "I certify that this research project titled ‘{title}’ was carried out by me, {name} ({regno}) in the Department of {department}, Faculty of {faculty}, Nnamdi Azikiwe University, Awka and that this is an original work which has not been submitted to this University or any other institution for the award of a degree or a diploma.";
const APPROVAL_TEXT =
  "This research project titled ‘{title}’ by {name} ({regno}) has been read and is accepted and approved for the award of the Bachelor of Science degree (BSc.) in the Department of {department}, Faculty of {faculty}, Nnamdi Azikiwe University, Awka.";

const ABSTRACT_ITEM = { id: "abstract", type: "abstract", requirement: "required", abstract_word_limit: 300, abstract_keywords: false } as const;
const ABSTRACT_RULES: AbstractRules = { words: [250, 300], paragraphs: 1 };

const ASPECT =
  "Opens with a short paragraph on what the section covers, then numbered sub-sections, each with a definition, how it works, a clear example and a citation. Working title.";

const SEMINAR_BODY: SchoolChapter[] = [
  {
    title: "Introduction",
    words: [1500, 2200],
    purpose:
      "Continuous paragraphs, no sub-sections: two or three cited definitions, background and significance, historical milestones, core principles, scope; the aim last.",
  },
  { title: "Types and Classification", words: [1800, 2800], purpose: `Types, classes or classifications of the topic. ${ASPECT}` },
  { title: "Approaches and Methods", words: [1800, 2800], purpose: `Strategies, approaches or methods. Bold each name at the start of its paragraph. ${ASPECT}` },
  { title: "Factors Affecting the Topic", words: [1800, 2800], purpose: `The factors that affect it. Bold each factor name. ${ASPECT}` },
  { title: "Applications and Uses", words: [1800, 2800], purpose: `Applications and uses, with advantages and disadvantages where they fit. ${ASPECT}` },
  { title: "Challenges and Future Prospects", words: [1500, 2400], purpose: `Challenges and future prospects. ${ASPECT}` },
  {
    title: "Conclusion",
    words: [350, 600],
    purpose:
      "Exactly four short paragraphs: why the topic matters; the approaches, types or methods covered; the key factors for success; the outlook. No new facts or citations.",
    unnumbered: true,
  },
];

/** Research project: five chapters, then Conclusion (not a chapter). The default chapters keep their uploads and ids. */
const PROJECT_BODY = (base: Chapter[]): Chapter[] => {
  const [ch1, ch2, ch3, ch4] = base;
  return [
    {
      ...ch1,
      title: "Introduction",
      purpose: "Continuous paragraphs, no sub-sections: definitions, background, concept, problem statement, significance and knowledge gaps; the aim as the last sentence.",
      sections: [],
    },
    { ...ch2, title: "Literature Review", purpose: "A current review that justifies the objectives; leave out anything that does not serve that purpose." },
    {
      ...ch3,
      title: "Materials and Methods",
      purpose: "Third person, reproducible procedures with exact measurements and the statistical methods; Latin names in italics; non-routine materials go in the Appendix.",
      sections: [],
    },
    {
      ...ch4,
      title: "Results",
      purpose: "Significant findings stated concisely, with references to tables, figures and plates; never repeat table data in the text.",
      sections: [],
    },
    {
      id: "ch5",
      title: "Discussion",
      requirement: "required",
      purpose: "Interpret the results, compare them with other studies and give cited reasons for agreement or disagreement.",
      word_range: ch4.word_range ?? [1500, 2500],
      sections: [],
    },
    {
      id: "conclusion",
      title: "Conclusion",
      requirement: "required",
      purpose: "The major findings and inferences; may include recommendations and further work. Not a chapter.",
      word_range: [400, 800],
      sections: [],
    },
  ];
};

const UNIZIK_VOICE =
  "Unizik format: English, reporting in the past tense; original work; indented paragraphs; author-year citations with 'and' (never '&') between two authors and 'et al.' for three or more.";

const UNIZIK: SchoolProfile = {
  id: "unizik",
  name: "Unizik",
  docTypes: {
    "seminar-paper": {
      body: SEMINAR_BODY,
      frontOps: [
        { op: "remove", target_id: "declaration" },
        { op: "remove", target_id: "certification" },
        { op: "remove", target_id: "approval_page" },
        { op: "replace", target_id: "abstract", value: ABSTRACT_ITEM },
      ],
      formatting: {
        ...UNIZIK_FORMATTING,
        numbering: { ...UNIZIK_FORMATTING.numbering, section_style: "1.1.1", chapter_style: "1", top_level_period: true },
        title_page: { blocks: SEMINAR_TITLE_PAGE },
      },
      citationStyle: "unizik",
      referenceStyle: "unizik",
      abstract: ABSTRACT_RULES,
      rules: { sectionOrder: ["introduction", "conclusion"] },
      sourceTarget: [30, 40],
      voice: UNIZIK_VOICE,
    },
    "research-project": {
      body: PROJECT_BODY,
      frontOps: [
        { op: "remove", target_id: "declaration" },
        {
          op: "replace",
          target_id: "certification",
          value: { type: "certification", requirement: "required", text: CERTIFICATION_TEXT, sign_off: ["student"] },
        },
        {
          op: "add",
          zone: "front_matter",
          position: { after_id: "certification" },
          value: { id: "approval_page", type: "approval_page", requirement: "required", text: APPROVAL_TEXT, sign_off: ["supervisor", "hod", "dean", "external"] },
        },
        { op: "replace", target_id: "abstract", value: ABSTRACT_ITEM },
      ],
      formatting: {
        ...UNIZIK_FORMATTING,
        numbering: { ...UNIZIK_FORMATTING.numbering, section_style: "none", chapter_style: "CHAPTER ONE" },
        title_page: { blocks: PROJECT_TITLE_PAGE },
      },
      citationStyle: "unizik",
      referenceStyle: "unizik",
      abstract: ABSTRACT_RULES,
      rules: { noDecimalHeadings: true, sectionOrder: ["introduction", "literature review", "materials and methods", "results", "discussion", "conclusion"] },
      voice: UNIZIK_VOICE,
    },
    // No Unizik structure was supplied for the I.T. report: it keeps its own structure, title page and sections and
    // takes only the format rules shared by every Unizik document.
    "it-report": {
      formatting: { ...UNIZIK_FORMATTING, numbering: { ...UNIZIK_FORMATTING.numbering, section_style: "none", chapter_style: "CHAPTER ONE" } },
      citationStyle: "unizik",
      referenceStyle: "unizik",
      abstract: ABSTRACT_RULES,
      rules: { noDecimalHeadings: true },
      voice: UNIZIK_VOICE,
    },
  },
};

export const PROFILES: readonly SchoolProfile[] = [UNIZIK];

/** The profile for a stored id; null and unknown ids give the default. */
export function profileFor(id: string | null | undefined): SchoolProfile {
  return PROFILES.find((p) => p.id === id) ?? DEFAULT_PROFILE;
}

/** The profile document type of a work type, or undefined when schools do not cover it. */
export function profileDocType(workType: string | null | undefined): ProfileDocType | undefined {
  const w = normaliseWorkType(workType);
  if (w === "seminar-paper") return "seminar-paper";
  if (w === "undergraduate-project" || w === "nd-project") return "research-project";
  if (w === "it-report") return "it-report";
  return undefined;
}

/** The school's rules for a work type, or undefined (default behaviour). */
export function docTypeProfile(schoolId: string | null | undefined, workType: string | null | undefined): DocTypeProfile | undefined {
  const type = profileDocType(workType);
  return type ? profileFor(schoolId).docTypes[type] : undefined;
}
