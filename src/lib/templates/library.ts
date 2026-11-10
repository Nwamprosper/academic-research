/**
 * Root template library, kept in code (not the database) for stage 1:
 * - `general_academic.<document_type>`: one root per document type, with a conventional structure and
 *   complete, generic formatting.
 * - `ng.<document_type>`: the Nigerian country layer. Same formatting for every type (the house default):
 *   A4, Times New Roman 12 pt, 1.5 spacing, justified, 2.54 cm margins with a 3.81 cm binding margin,
 *   "CHAPTER ONE" openers, 1.1 / 1.1.1 sections, lower-roman preliminary pages then Arabic from Chapter
 *   One, chapter-based captions and an alphabetical REFERENCES list. Its structure ops add the
 *   declaration and certification pages Nigerian institutions commonly expect.
 *
 * Long documents carry their degree level: the undergraduate project has five chapters; the Masters
 * dissertation adds Conceptual Framework, Operational Definitions of Terms and a required Contribution to
 * Knowledge, with chapters about 1.5× longer; the PhD thesis has the same extras, six chapters (Results and
 * Discussion apart) and chapters about 2.5× longer. Methodology and Results are the student's own uploads
 * (`content_source: "user_upload"`) except in a proposal, which describes a planned method. Every chapter
 * of the project, dissertation, thesis, proposal and paper structures has a `word_range`.
 *
 * Every value here is a general convention, curated by hand. None of it claims to be the requirement of
 * any real institution. Client-safe.
 */
import type { WorkType } from "@/lib/work-types";
import type { BackItem, Chapter, DocumentType, FormattingDiff, FrontItem, Provenance, Section, Template, TitleBlock, UploadRequest } from "./schema";

const VERSION = { label: "2026.1", effective_year: 2026 } as const;

const CONVENTION: Provenance = {
  evidence_level: "general_convention",
  sources: [{ type: "manual_curation", reference: "internal:general-convention", contributes: ["structure", "formatting", "citation"] }],
  confidence: { score: 0.5, field_confidence: { structure: 0.55, formatting: 0.45, citation: 0.6 } },
};

const NG_PROVENANCE: Provenance = {
  evidence_level: "manually_curated",
  sources: [{ type: "manual_curation", reference: "internal:ng-common-practice", contributes: ["structure", "formatting", "citation"] }],
  confidence: { score: 0.6, field_confidence: { structure: 0.6, formatting: 0.55, citation: 0.6 } },
};

const NOTE = "General convention, curated by hand. Not the stated requirement of any real institution.";

/* ---------------------------------------------------------------- work types */

/** Schema document type for each work type (`src/lib/work-types.ts`). */
export const DOCUMENT_TYPE_BY_WORK_TYPE: Record<WorkType, DocumentType> = {
  general: "other",
  "undergraduate-project": "project",
  "nd-project": "project",
  "masters-dissertation": "dissertation",
  "phd-thesis": "thesis",
  "research-proposal": "research_proposal",
  "grant-proposal": "research_proposal",
  "seminar-paper": "seminar_paper",
  "term-paper": "essay",
  "literature-review": "literature_review",
  "journal-article": "journal_article",
  "conference-paper": "conference_paper",
  "technical-report": "technical_report",
  "case-study": "case_study",
  "capstone-project": "capstone",
  "institution-document": "other",
  "it-report": "siwes_report",
  presentation: "presentation",
};

/* ---------------------------------------------------------------- building blocks */

const front = (type: FrontItem["type"], requirement: FrontItem["requirement"], extra: Partial<FrontItem> = {}): FrontItem => ({
  id: type,
  type,
  requirement,
  ...extra,
});

const sec = (id: string, title: string, extra: Partial<Section> = {}): Section => ({ id, title, requirement: "required", ...extra });

const chapter = (id: string, title: string, sections: Section[], extra: Partial<Chapter> = {}): Chapter => ({
  id,
  title,
  requirement: "required",
  sections,
  ...extra,
});

const REFERENCES: BackItem = { id: "references", type: "references", requirement: "required" };
const APPENDICES: BackItem = { id: "appendices", type: "appendices", requirement: "common", appendix_label_style: "Appendix A" };

/** Preliminary pages of a long document in the generic root. The Nigerian layer adds declaration and certification. */
const LONG_FRONT: FrontItem[] = [
  front("title_page", "required"),
  front("dedication", "common"),
  front("acknowledgement", "common"),
  front("abstract", "required", { abstract_word_limit: 300, abstract_keywords: true }),
  front("table_of_contents", "required", { generate_from: "headings" }),
  front("list_of_tables", "common", { generate_from: "table_captions" }),
  front("list_of_figures", "common", { generate_from: "figure_captions" }),
];

/** Degree level of a long document: it decides extra sections and chapter lengths. */
type Level = "undergraduate" | "masters" | "phd";

/** Chapter lengths scale from the undergraduate ranges: Masters about 1.5×, PhD about 2.5×. */
const LEVEL_SCALE: Record<Level, number> = { undergraduate: 1, masters: 1.5, phd: 2.5 };

/** Undergraduate word range scaled to a level, rounded to the nearest 250 words. */
const words = (range: [number, number], level: Level = "undergraduate"): [number, number] => {
  const round = (n: number) => Math.round((n * LEVEL_SCALE[level]) / 250) * 250;
  return [round(range[0]), round(range[1])];
};

/** Undergraduate word ranges per chapter of the five-chapter structure. */
const UG_WORDS = {
  ch1: [2000, 3000],
  ch2: [3500, 5000],
  ch3: [2000, 3000],
  ch4: [2500, 4000],
  ch5: [1500, 2500],
  discussion: [2000, 3000],
} satisfies Record<string, [number, number]>;

/**
 * What the student is asked for when a chapter can be their own (Methodology, Results). The upload is
 * optional: without it the chapter is written as a planned method or illustrative results, labelled as such.
 */
const chapterUpload = (prompt: string): UploadRequest => ({
  prompt: prompt.replace(/\.$/, ", or continue to have it written as a labelled draft."),
  accepted_formats: ["docx", "pdf", "txt"],
  blocking: false,
  ai_role: "restructure_to_template",
  checks: ["required_sections_present", "section_order_matches", "tables_figures_captioned", "objectives_addressed"],
  allow_skip: true,
});

/** Printed under the chapter heading when the AI writes the chapter with no material from the student. */
const PLANNED_METHOD_LABEL = "Planned method, no data collected";
const ILLUSTRATIVE_RESULTS_LABEL = "Illustrative, not your data";

const higher = (level: Level) => level !== "undergraduate";

function chapterOne(level: Level, range: [number, number] = words(UG_WORDS.ch1, level)): Chapter {
  return chapter(
    "ch1",
    "Introduction",
    [
      sec("ch1-background", "Background of the Study"),
      sec("ch1-problem", "Statement of the Problem"),
      sec("ch1-aim", "Aim and Objectives of the Study"),
      sec("ch1-questions", "Research Questions"),
      sec("ch1-hypotheses", "Research Hypotheses", { requirement: "common", applies_when: { study_type: ["quantitative"] } }),
      sec("ch1-significance", "Significance of the Study"),
      sec("ch1-scope", "Scope of the Study"),
      sec("ch1-limitations", "Limitations of the Study", { requirement: "common" }),
      higher(level) ? sec("ch1-terms", "Operational Definitions of Terms") : sec("ch1-terms", "Definition of Terms", { requirement: "common" }),
    ],
    { purpose: "Introduce the study, the problem it addresses and what it sets out to do.", word_range: range },
  );
}

function chapterTwo(level: Level, range: [number, number] = words(UG_WORDS.ch2, level)): Chapter {
  return chapter(
    "ch2",
    "Literature Review",
    [
      sec("ch2-conceptual", "Conceptual Review"),
      ...(higher(level) ? [sec("ch2-conceptual-framework", "Conceptual Framework")] : []),
      sec("ch2-theoretical", "Theoretical Framework"),
      sec("ch2-empirical", "Empirical Review"),
      sec("ch2-gap", "Gap in the Literature", { requirement: higher(level) ? "required" : "common" }),
    ],
    { purpose: "Review the concepts, theories and earlier studies the work builds on.", word_range: range },
  );
}

function chapterThree(level: Level, source: Chapter["content_source"], range: [number, number] = words(UG_WORDS.ch3, level)): Chapter {
  const planned = source !== "user_upload";
  return chapter(
    "ch3",
    "Research Methodology",
    [
      sec("ch3-design", "Research Design"),
      sec("ch3-population", "Population of the Study"),
      sec("ch3-sample", "Sample Size and Sampling Technique"),
      sec("ch3-instrument", "Research Instrument"),
      sec("ch3-validity", "Validity and Reliability of the Instrument", { requirement: "common" }),
      sec("ch3-collection", "Method of Data Collection"),
      sec("ch3-analysis", "Method of Data Analysis"),
    ],
    {
      purpose: planned ? "Describe how the study will be carried out." : "Describe how the study was carried out.",
      content_source: source,
      ...(source === "user_upload_or_ai" ? { upload_request: chapterUpload("Upload your Chapter Three (Research Methodology)."), ai_label: PLANNED_METHOD_LABEL } : {}),
      word_range: range,
    },
  );
}

/** Undergraduate and Masters: results and their discussion in one chapter. PhD: results only (discussion is Chapter Five). */
function chapterFour(level: Level): Chapter {
  const withDiscussion = level !== "phd";
  return chapter(
    "ch4",
    withDiscussion ? "Data Presentation, Analysis and Discussion" : "Data Presentation and Analysis",
    [
      sec("ch4-presentation", "Data Presentation"),
      sec("ch4-analysis", "Data Analysis"),
      sec("ch4-hypotheses", "Test of Hypotheses", { requirement: "common", applies_when: { study_type: ["quantitative"] } }),
      ...(withDiscussion ? [sec("ch4-discussion", "Discussion of Findings")] : []),
    ],
    {
      purpose: withDiscussion ? "Present and interpret the results from the student's own data." : "Present and analyse the results from the student's own data.",
      content_source: "user_upload_or_ai",
      ai_label: ILLUSTRATIVE_RESULTS_LABEL,
      upload_request: chapterUpload(withDiscussion ? "Upload your Chapter Four (Data Presentation, Analysis and Discussion)." : "Upload your Chapter Four (Data Presentation and Analysis)."),
      word_range: words(UG_WORDS.ch4, level),
    },
  );
}

/** The closing chapter: Chapter Five (undergraduate, Masters) or Chapter Six (PhD). */
function closingChapter(level: Level): Chapter {
  const phd = level === "phd";
  return chapter(
    phd ? "ch6" : "ch5",
    phd ? "Summary, Conclusions, Contribution to Knowledge and Recommendations" : "Summary, Conclusion and Recommendations",
    [
      sec(phd ? "ch6-summary" : "ch5-summary", "Summary of Findings"),
      sec(phd ? "ch6-conclusion" : "ch5-conclusion", phd ? "Conclusions" : "Conclusion"),
      sec(phd ? "ch6-contribution" : "ch5-contribution", "Contribution to Knowledge", { requirement: higher(level) ? "required" : "optional" }),
      sec(phd ? "ch6-recommendations" : "ch5-recommendations", "Recommendations"),
      sec(phd ? "ch6-further" : "ch5-further", "Suggestions for Further Studies", { requirement: higher(level) ? "required" : "common" }),
    ],
    { purpose: "Summarise the study, conclude and recommend.", word_range: words(UG_WORDS.ch5, level) },
  );
}

/** PhD Chapter Five: the student's own discussion, or one written with their results (Chapter Four) as input. */
const PHD_DISCUSSION = chapter(
  "ch5",
  "Discussion of Findings",
  [
    sec("ch5-discussion", "Discussion of Findings"),
    sec("ch5-theoretical", "Theoretical Implications of the Findings"),
    sec("ch5-practical", "Practical Implications of the Findings", { requirement: "common" }),
  ],
  {
    purpose: "Interpret the results of Chapter Four against the objectives, hypotheses and the reviewed literature.",
    content_source: "user_upload_or_ai",
    upload_request: { ...chapterUpload("Upload your Chapter Five (Discussion of Findings), or continue without it."), blocking: false, allow_skip: true },
    word_range: words(UG_WORDS.discussion, "phd"),
  },
);

const FIVE_CHAPTERS = [chapterOne("undergraduate"), chapterTwo("undergraduate"), chapterThree("undergraduate", "user_upload_or_ai"), chapterFour("undergraduate"), closingChapter("undergraduate")];
const MASTERS_CHAPTERS = [chapterOne("masters"), chapterTwo("masters"), chapterThree("masters", "user_upload_or_ai"), chapterFour("masters"), closingChapter("masters")];
const PHD_CHAPTERS = [chapterOne("phd"), chapterTwo("phd"), chapterThree("phd", "user_upload_or_ai"), chapterFour("phd"), PHD_DISCUSSION, closingChapter("phd")];
/** A capstone is written from the student's materials; Chapters Three and Four are optional uploads like any project. */
const CAPSTONE_CHAPTERS = FIVE_CHAPTERS;
/* ---------------------------------------------------------------- structure as data */

export type StructureChapter = {
  number: number;
  title: string;
  /** generated: written from sources; planned-method: a plan, not a record of work done; conclusion: closing chapter. */
  kind: "generated" | "planned-method" | "conclusion";
  minSources?: number;
  words?: [number, number];
  /** Use the full section outline of a research chapter instead of a plain chapter. */
  rich?: "introduction" | "literature";
};

export type WorkStructure = {
  /** Front pages in printed order; empty means none. */
  preliminaries: FrontItem["type"][];
  chapters: StructureChapter[];
  back: ("References" | "Appendices")[];
};

/** The thesis layout's preliminary pages. Declaration and certification come from the Nigerian layer. */
const THESIS_PRELIMS: FrontItem["type"][] = ["title_page", "declaration", "certification", "dedication", "acknowledgement", "abstract", "table_of_contents", "list_of_tables", "list_of_figures"];
const ARTICLE_PRELIMS: FrontItem["type"][] = ["title_page", "abstract"];
const MATERIALS_AND_METHOD = "Materials and Method";

const GENERAL: WorkStructure = {
  preliminaries: THESIS_PRELIMS,
  chapters: [
    { number: 1, title: "Introduction", kind: "generated", words: [500, 1000] },
    { number: 2, title: "Discussion", kind: "generated", words: [2500, 4000] },
    { number: 3, title: "Conclusion", kind: "conclusion", words: [400, 800] },
  ],
  back: ["References"],
};

const PROPOSAL: WorkStructure = {
  preliminaries: THESIS_PRELIMS,
  chapters: [
    { number: 1, title: "Introduction", kind: "generated", rich: "introduction", words: [1500, 2500] },
    { number: 2, title: "Literature Review", kind: "generated", rich: "literature", minSources: 3, words: [2500, 4000] },
    { number: 3, title: MATERIALS_AND_METHOD, kind: "planned-method", words: [1500, 2500] },
  ],
  back: ["References", "Appendices"],
};

/** One structure per work type; the long documents (project, dissertation, thesis, capstone, IT report) keep their chapter builders above. */
export const WORK_STRUCTURES: Partial<Record<WorkType, WorkStructure>> = {
  general: GENERAL,
  "institution-document": GENERAL,
  "seminar-paper": {
    preliminaries: THESIS_PRELIMS,
    chapters: [
      { number: 1, title: "Introduction", kind: "generated", words: [500, 800] },
      { number: 2, title: "Literature Review", kind: "generated", minSources: 3, words: [1500, 2500] },
      { number: 3, title: MATERIALS_AND_METHOD, kind: "planned-method", words: [600, 1000] },
      { number: 4, title: "Conclusion and Recommendations", kind: "conclusion", words: [400, 700] },
    ],
    back: ["References"],
  },
  "term-paper": {
    preliminaries: THESIS_PRELIMS,
    chapters: [
      { number: 1, title: "Introduction", kind: "generated", words: [300, 500] },
      { number: 2, title: "Literature Review", kind: "generated", words: [800, 1500] },
      { number: 3, title: "Discussion", kind: "generated", words: [1000, 1800] },
      { number: 4, title: "Conclusion", kind: "conclusion", words: [300, 500] },
    ],
    back: ["References"],
  },
  "research-proposal": PROPOSAL,
  "grant-proposal": PROPOSAL,
  "literature-review": {
    preliminaries: THESIS_PRELIMS,
    chapters: [
      { number: 1, title: "Introduction", kind: "generated", words: [400, 700] },
      { number: 2, title: "Review of the Literature", kind: "generated", words: [2500, 4000] },
      { number: 3, title: "Gaps in the Literature", kind: "generated", words: [400, 800] },
      { number: 4, title: "Conclusion", kind: "conclusion", words: [300, 600] },
    ],
    back: ["References"],
  },
  "journal-article": {
    preliminaries: ARTICLE_PRELIMS,
    chapters: [
      { number: 1, title: "Introduction", kind: "generated", words: [600, 1000] },
      { number: 2, title: "Literature Review", kind: "generated", words: [1200, 2000] },
      { number: 3, title: "Methods", kind: "generated", words: [800, 1500] },
      { number: 4, title: "Results", kind: "generated", words: [1000, 1800] },
      { number: 5, title: "Discussion", kind: "generated", words: [1000, 1800] },
      { number: 6, title: "Conclusion", kind: "conclusion", words: [300, 600] },
    ],
    back: ["References"],
  },
  "conference-paper": {
    preliminaries: ARTICLE_PRELIMS,
    chapters: [
      { number: 1, title: "Introduction", kind: "generated", words: [500, 800] },
      { number: 2, title: "Methods", kind: "generated", words: [600, 1200] },
      { number: 3, title: "Results", kind: "generated", words: [800, 1500] },
      { number: 4, title: "Conclusion", kind: "conclusion", words: [300, 600] },
    ],
    back: ["References"],
  },
  "technical-report": {
    preliminaries: THESIS_PRELIMS,
    chapters: [
      { number: 1, title: "Introduction", kind: "generated", words: [500, 900] },
      { number: 2, title: "Method", kind: "generated", words: [800, 1500] },
      { number: 3, title: "Findings", kind: "generated", words: [1200, 2200] },
      { number: 4, title: "Conclusion and Recommendations", kind: "conclusion", words: [400, 800] },
    ],
    back: ["References", "Appendices"],
  },
  "case-study": {
    preliminaries: THESIS_PRELIMS,
    chapters: [
      { number: 1, title: "Introduction", kind: "generated", words: [400, 800] },
      { number: 2, title: "The Case", kind: "generated", words: [800, 1500] },
      { number: 3, title: "Analysis", kind: "generated", words: [1200, 2200] },
      { number: 4, title: "Lessons, Conclusion and Recommendations", kind: "conclusion", words: [400, 800] },
    ],
    back: ["References"],
  },
};

/** The structure that fills a document type's root; the first work type that maps to the type decides. */
export function structureForDocumentType(type: DocumentType): WorkStructure | undefined {
  const workType = (Object.keys(DOCUMENT_TYPE_BY_WORK_TYPE) as WorkType[]).find((w) => DOCUMENT_TYPE_BY_WORK_TYPE[w] === type && WORK_STRUCTURES[w]);
  return workType ? WORK_STRUCTURES[workType] : undefined;
}

/** Chapter for a structure entry. A planned method keeps the method sections; `rich` chapters keep their sections. */
function structureChapter(c: StructureChapter): Chapter {
  const id = `ch${c.number}`;
  const words = c.words ? { word_range: c.words } : {};
  if (c.kind === "planned-method") {
    return { ...chapterThree("undergraduate", "ai_generated", c.words), id, title: c.title };
  }
  if (c.rich === "introduction") return { ...chapterOne("undergraduate", c.words), id };
  if (c.rich === "literature") return { ...chapterTwo("undergraduate", c.words), id };
  return chapter(id, c.title, [], words);
}

const BACK_ITEMS = { References: REFERENCES, Appendices: APPENDICES } as const;
const PRELIM_ITEMS = new Map(LONG_FRONT.map((f) => [f.type, f]));
/** Pages the Nigerian layer adds; the generic root never carries them. */
const COUNTRY_PRELIMS = new Set<FrontItem["type"]>(["declaration", "certification"]);

function structureRoot(s: WorkStructure): RootSpec {
  return {
    front: s.preliminaries.filter((t) => !COUNTRY_PRELIMS.has(t)).map((t) => PRELIM_ITEMS.get(t) ?? front(t, "common")),
    body: s.chapters.map(structureChapter),
    back: s.back.map((b) => (b === "Appendices" && s.chapters.some((c) => c.kind === "planned-method") ? { ...APPENDICES, requirement: "optional" as const } : BACK_ITEMS[b])),
  };
}

/** Preliminary pages of a SIWES / IT report: the declaration is added after the title page by the Nigerian layer. */
const SIWES_FRONT: FrontItem[] = [
  front("title_page", "required"),
  front("dedication", "required"),
  front("acknowledgement", "required"),
  front("table_of_contents", "required", { generate_from: "headings" }),
  front("list_of_figures", "common", { generate_from: "figure_captions" }),
  front("list_of_tables", "common", { generate_from: "table_captions" }),
  // Printed only when the report spells out abbreviations (the exporters leave it out otherwise).
  front("list_of_abbreviations", "common"),
];

/** Same chapter titles and order as `IT_REPORT_CHAPTERS` (src/lib/it-report/chapters.ts). */
const SIWES_CHAPTERS: Chapter[] = [
  chapter("ch1", "Introduction", [sec("ch1-siwes", "The Students Industrial Work Experience Scheme"), sec("ch1-objectives", "Aims and Objectives of the Training")]),
  chapter("ch2", "Profile of the Host Organisation", [sec("ch2-profile", "Profile of the Organisation"), sec("ch2-structure", "Organisational Structure", { requirement: "common" }), sec("ch2-unit", "Department of Attachment")]),
  chapter("ch3", "Activities and Experience Acquired", [sec("ch3-activities", "Tasks and Activities"), sec("ch3-tools", "Tools, Equipment and Procedures", { requirement: "common" }), sec("ch3-skills", "Skills Acquired", { requirement: "common" })], {
    content_source: "user_upload_or_ai",
  }),
  chapter("ch4", "Challenges, Observations and Lessons Learnt", [sec("ch4-challenges", "Challenges Encountered"), sec("ch4-observations", "Observations", { requirement: "common" }), sec("ch4-lessons", "Lessons Learnt")]),
  chapter("ch5", "Summary, Conclusion and Recommendations", [sec("ch5-summary", "Summary"), sec("ch5-conclusion", "Conclusion"), sec("ch5-recommendations", "Recommendations")]),
];

/* ---------------------------------------------------------------- formatting */

const heading = (size: number, bold: boolean, kase: "upper" | "title" | "sentence", alignment: "left" | "center", extra: { italic?: boolean; before?: number; after?: number; pageBreak?: boolean } = {}) => ({
  size_pt: size,
  bold,
  italic: extra.italic ?? false,
  case: kase,
  alignment,
  space_before_pt: extra.before ?? 12,
  space_after_pt: extra.after ?? 6,
  page_break_before: extra.pageBreak ?? false,
});

const block = (field: TitleBlock["field"], extra: Partial<TitleBlock> = {}): TitleBlock => ({ field, ...extra });

/** Formal title page, top to bottom. 24 pt after a block ends a group; groups are spread down the page. */
const TITLE_BLOCKS: TitleBlock[] = [
  block("title", { case: "upper", bold: true, size_pt: 14, spacing_after_pt: 24 }),
  block("custom_text", { text: "By" }),
  block("author"),
  block("matric_no", { spacing_after_pt: 24 }),
  block("submission_statement"),
  block("department"),
  block("faculty"),
  block("institution", { spacing_after_pt: 24 }),
  block("degree_statement", { spacing_after_pt: 24 }),
  block("supervisor", { spacing_after_pt: 24 }),
  block("month_year"),
];

/** Generic root formatting: complete, so every chain resolves to a printable layout. */
const ROOT_FORMATTING: FormattingDiff = {
  page: { size: "A4", margins_cm: { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54, binding_extra_left: 0 } },
  typography: {
    body_font: "Times New Roman",
    body_size_pt: 12,
    alignment: "left",
    first_line_indent_cm: 1.27,
    headings: {
      chapter_title: heading(12, true, "upper", "center", { before: 0, after: 12, pageBreak: true }),
      h1: heading(12, true, "sentence", "left"),
      h2: heading(12, true, "sentence", "left"),
      h3: heading(12, true, "sentence", "left", { italic: true }),
      h4: heading(12, false, "sentence", "left", { italic: true }),
    },
  },
  spacing: { line_spacing: 2, paragraph_after_pt: 6, block_quote_line_spacing: 1, reference_line_spacing: 2 },
  numbering: {
    front_matter_pages: "lower-roman",
    body_pages: "arabic",
    page_number_position: "bottom-center",
    chapter_style: "CHAPTER 1",
    section_style: "1.1.1",
    restart_page_numbers_at_chapter_one: true,
  },
  tables_and_figures: {
    table_caption_position: "above",
    figure_caption_position: "below",
    caption_numbering: "sequential",
    caption_label_style: "Table 1:",
    caption_font_size_pt: 12,
  },
  header_footer: { header_text: null, footer_text: null },
  citation: { style: "APA", edition: "7th", in_text_format: "author-date", reference_list_title: "References", hanging_indent: true, sort_order: "alphabetical" },
  title_page: { blocks: TITLE_BLOCKS },
  language: "en-GB",
};

/** The Nigerian norm: the house default for every document type. */
export const NG_FORMATTING: FormattingDiff = {
  page: { size: "A4", margins_cm: { top: 2.54, right: 2.54, bottom: 2.54, left: 3.81, binding_extra_left: 0 } },
  typography: {
    body_font: "Times New Roman",
    body_size_pt: 12,
    alignment: "justified",
    first_line_indent_cm: 1.27,
    headings: {
      chapter_title: heading(12, true, "upper", "center", { before: 0, after: 12, pageBreak: true }),
      h1: heading(12, true, "upper", "left"),
      h2: heading(12, true, "sentence", "left"),
      h3: heading(12, true, "sentence", "left", { italic: true }),
      h4: heading(12, false, "sentence", "left", { italic: true }),
    },
  },
  spacing: { line_spacing: 1.5, paragraph_after_pt: 6, block_quote_line_spacing: 1, reference_line_spacing: 1.5 },
  numbering: {
    front_matter_pages: "lower-roman",
    body_pages: "arabic",
    page_number_position: "bottom-center",
    chapter_style: "CHAPTER ONE",
    section_style: "1.1.1",
    restart_page_numbers_at_chapter_one: true,
  },
  tables_and_figures: {
    table_caption_position: "above",
    figure_caption_position: "below",
    caption_numbering: "chapter-based",
    caption_label_style: "Table 4.1:",
    caption_font_size_pt: 12,
  },
  citation: { reference_list_title: "REFERENCES", hanging_indent: true, sort_order: "alphabetical" },
  language: "en-GB",
};

/** SIWES / IT reports use these margins (left 2.5, right 2.0, top 2.5, bottom 2.0 cm) in place of the national default. */
const SIWES_FORMATTING: FormattingDiff = { ...NG_FORMATTING, page: { size: "A4", margins_cm: { top: 2.5, right: 2.0, bottom: 2.0, left: 2.5, binding_extra_left: 0 } } };

/* ---------------------------------------------------------------- roots */

type RootSpec = { front: FrontItem[]; body: Chapter[]; back: BackItem[]; formatting?: FormattingDiff; level?: Template["scope"]["academic_level"] };

const fromStructure = (type: DocumentType): RootSpec => structureRoot(structureForDocumentType(type)!);

const ROOTS: Record<DocumentType, RootSpec> = {
  project: { front: LONG_FRONT, body: FIVE_CHAPTERS, back: [REFERENCES, APPENDICES], level: "undergraduate" },
  dissertation: { front: LONG_FRONT, body: MASTERS_CHAPTERS, back: [REFERENCES, APPENDICES], level: "masters" },
  thesis: { front: LONG_FRONT, body: PHD_CHAPTERS, back: [REFERENCES, APPENDICES], level: "phd" },
  capstone: { front: LONG_FRONT, body: CAPSTONE_CHAPTERS, back: [REFERENCES, APPENDICES], level: "undergraduate" },
  research_proposal: fromStructure("research_proposal"),
  literature_review: fromStructure("literature_review"),
  seminar_paper: fromStructure("seminar_paper"),
  essay: fromStructure("essay"),
  journal_article: fromStructure("journal_article"),
  conference_paper: fromStructure("conference_paper"),
  technical_report: fromStructure("technical_report"),
  case_study: fromStructure("case_study"),
  siwes_report: { front: SIWES_FRONT, body: SIWES_CHAPTERS, back: [REFERENCES, APPENDICES] },
  /** Formatting-light: the .pptx keeps its own theme; this only shapes a PDF fallback. */
  presentation: { front: [front("title_page", "required")], body: [chapter("slides", "Slides", [])], back: [REFERENCES] },
  other: fromStructure("other"),
};

export const rootId = (type: DocumentType) => `general_academic.${type}`;
export const countryId = (country: string, type: DocumentType) => `${country.toLowerCase()}.${type}`;

function rootTemplate(type: DocumentType, spec: RootSpec): Template {
  return {
    _note: NOTE,
    template_id: rootId(type),
    version: VERSION,
    layer: "general_academic",
    scope: { document_type: type, ...(spec.level ? { academic_level: spec.level } : {}) },
    extends: null,
    status: "needs_review",
    structure: { front_matter: spec.front, body: spec.body, back_matter: spec.back },
    formatting: spec.formatting ?? ROOT_FORMATTING,
    provenance: CONVENTION,
  };
}

/** Declaration and certification after the title page, as commonly expected in Nigeria. */
const NG_FRONT_OPS: NonNullable<NonNullable<Template["structure"]>["ops"]> = [
  { op: "add", zone: "front_matter", position: { after_id: "title_page" }, value: front("declaration", "common") },
  { op: "add", zone: "front_matter", position: { after_id: "declaration" }, value: front("certification", "required") },
];

/** The Nigerian pages a type's structure asks for; types without a structure entry (project, thesis...) keep both. */
function ngFrontOps(type: DocumentType): typeof NG_FRONT_OPS {
  if (type === "presentation") return [];
  if (type === "siwes_report") return NG_FRONT_OPS.slice(0, 1);
  const structure = structureForDocumentType(type);
  if (!structure) return NG_FRONT_OPS;
  return structure.preliminaries.includes("declaration") ? NG_FRONT_OPS : [];
}

function ngTemplate(type: DocumentType): Template {
  return {
    _note: NOTE,
    template_id: countryId("NG", type),
    version: VERSION,
    layer: "country",
    scope: { country: "NG", document_type: type },
    extends: rootId(type),
    status: "needs_review",
    structure: { ops: ngFrontOps(type) },
    formatting: type === "siwes_report" ? SIWES_FORMATTING : NG_FORMATTING,
    provenance: NG_PROVENANCE,
  };
}

export const TEMPLATE_LIBRARY: ReadonlyMap<string, Template> = new Map(
  (Object.entries(ROOTS) as [DocumentType, RootSpec][]).flatMap(([type, spec]) => {
    const root = rootTemplate(type, spec);
    const ng = ngTemplate(type);
    return [
      [root.template_id, root],
      [ng.template_id, ng],
    ] as const;
  }),
);

export function libraryTemplate(id: string): Template | undefined {
  return TEMPLATE_LIBRARY.get(id);
}

/** Countries whose documents use the Nigerian layer. No country (an unset brief) keeps the Nigerian default. */
const isNigeria = (country?: string | null) => !country?.trim() || /^(ng|nga|nigeria)$/i.test(country.trim());

/** The library template a document starts from: the Nigerian layer for Nigeria (or no country), else the generic root. */
export function baseTemplateId(type: DocumentType, country?: string | null): string {
  return isNigeria(country) ? countryId("NG", type) : rootId(type);
}
