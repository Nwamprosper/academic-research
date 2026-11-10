/**
 * Standalone print HTML for a PDF export. The stored text goes through the same Markdown + KaTeX pipeline
 * as the output page (`prepareMarkdown`, `remarkSlots`, GFM, remark-math, rehype-katex), rendered to a
 * static string: citations become plain author-year text (no links or hover cards), raw HTML in the text
 * is dropped, and every value inserted here is escaped. Pure: fonts and KaTeX styles are passed in.
 *
 * Layout follows the document's resolved academic template (`src/lib/templates/layout.ts`): page size and
 * margins, type, spacing, heading styles, chapter openers, section numbers, captions, the title page
 * blocks, the preliminary pages of the template's front matter and the reference list. The preliminary
 * part and the body are wrapped separately so the PDF can be printed in two passes (see `pdf.ts`).
 */
import { fillSegments } from "./tokens";
import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import type { CitationStyleId } from "@/lib/ai/citations";
import { EXPORT_COPY } from "@/lib/copy/export";
import { OUTPUT_COPY } from "@/lib/copy";
import { abbreviationsOf } from "@/lib/it-report/abbreviations";
import { splitChapters, joinChapters } from "@/lib/it-report/report";
import { captionSeparator, numberFigures, type FigureView } from "@/lib/figures/markdown";
import { numberTables } from "@/lib/figures/tables";
import { prepareMarkdown, remarkSlots, type Slot } from "@/lib/generation/markdown";
import { citeText } from "@/lib/generation/plain";
import { labelSegments } from "@/lib/citations/render";
import { CHAPTER_KINDS, CITE_TOKEN_RE, parseCiteToken, type StoredReference } from "@/lib/generation/types";
import { figureNumberingOf, fontStack, lineHeightOf, PAGE_SIZE_CM, pageMarginsCm, resolveLayout, type DocumentLayout, type LayoutKind } from "@/lib/templates/layout";
import { cssLineHeight, type FrontItem, type HeadingStyle, type TitleBlock } from "@/lib/templates/schema";
import type { CoverField, CoverPage } from "./cover";
import { collectHeadings, numberHeadings, numberRomanLevel, REFERENCE_TITLE_RE, textOf, type Heading } from "./numbering";
import { toTitleCase } from "@/lib/citations/reference";
import { chapterOpener } from "./format";
import type { PaginateOptions } from "./paginate";
import { isNumericStyle } from "@/lib/ai/citation-styles";
import { referenceList, type PrintReference } from "./references";

export type PrintInput = {
  cover: CoverPage;
  kind: LayoutKind;
  /** Stored display content (`Generation.content`, with cite tokens). */
  markdown: string;
  /** Every reference of the output in the chosen style (cited and not). */
  references: PrintReference[];
  style: CitationStyleId;
  /** Resolved layout; the house layout for the output kind when omitted. */
  layout?: DocumentLayout;
  /** Full documents: the written preliminary pages (plain text) in place of their placeholders. */
  frontContent?: { dedication?: string; acknowledgement?: string; abstract?: string; keywords?: string[] };
  /** Full documents: an appendices page (a placeholder for the student) after the references. */
  appendices?: boolean;
  /** Export reference (owner's public code and the export's watermark id), printed very small. */
  trace?: string | null;
  /** The project's figures, with image bytes for those placed in the text. */
  figures?: PrintFigure[];
};

export type PrintFigure = FigureView & {
  /** Downscaled, metadata-free image bytes; null shows a placeholder. */
  image: {
    data: Uint8Array;
    mediaType: "image/png" | "image/jpeg" | "image/svg+xml";
    width: number;
    height: number;
    /** SVG only: a PNG copy for Word versions that cannot show SVG. */
    fallback?: Uint8Array;
  } | null;
};

export { captionSeparator };

/** Plain text as escaped paragraphs (blank lines separate paragraphs). */
function plainParagraphs(value: string): string {
  return value
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

const F = EXPORT_COPY.formal;
const KATEX_OPTIONS = { throwOnError: false, strict: "ignore", errorColor: "#b00020" } as const;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const text = (value: string): Text => ({ type: "text", value });
const el = (tagName: string, className: string | null, children: ElementContent[]): Element => ({
  type: "element",
  tagName,
  properties: className ? { className: [className] } : {},
  children,
});

type Context = {
  slots: Slot[];
  refs: Map<string, StoredReference>;
  tables: string[];
  figures: string[];
  captionSeparator: string;
  images: Map<string, PrintFigure>;
  /** Source keys already cited, in reading order (for first-mention forms of corporate authors). */
  seen: Set<string>;
};

/** A paragraph holding only a figure token becomes the figure: the image, or a placeholder box. */
function figureElement(node: Element, ctx: Context): Element | null {
  const children = node.children.filter((c) => !(c.type === "text" && !c.value.trim()));
  const only = children[0];
  if (children.length !== 1 || only.type !== "element" || only.tagName !== "cite-slot") return null;
  const slot = ctx.slots[Number(only.properties?.dataSlot)];
  if (slot?.kind !== "figure") return null;
  const figure = ctx.images.get(slot.body);
  if (!figure) return null;
  const inner: Element = figure.image
    ? {
        type: "element",
        tagName: "img",
        properties: {
          src: `data:${figure.image.mediaType};base64,${Buffer.from(figure.image.data).toString("base64")}`,
          alt: figure.caption,
        },
        children: [],
      }
    : el("div", "figure-placeholder", [text(F.figurePlaceholder)]);
  return { type: "element", tagName: "div", properties: { className: ["figure-image"], dataFigure: slot.body }, children: [inner] };
}

/** Cite and summary-source slots become plain text; live markers (never stored) are dropped. */
function slotContent(node: Element, ctx: Context): ElementContent[] {
  const slot = ctx.slots[Number(node.properties?.dataSlot)];
  if (!slot) return [];
  if (slot.kind === "cite") {
    // Italic spans (`*et al.*`) become <em>; each corporate author is named in full on first mention only.
    return labelSegments(citeText(parseCiteToken(slot.body), ctx.refs, ctx.seen)).map((s) => (s.italic ? el("em", null, [text(s.text)]) : text(s.text)));
  }
  if (slot.kind === "paper") {
    const ref = ctx.refs.get(slot.body);
    return ref ? [el("span", "source-label", [text(ref.inText)])] : [];
  }
  return [];
}

const TABLE_CAPTION_RE = /^\s*Table\s+\d+/i;
const FIGURE_CAPTION_RE = /^\s*Figure\s+\d+(\.\d+)*\s*[:.\-\u2013]/i;
const CAPTION_LABEL_RE = /^(\s*)(Table|Figure)\s+(\d+(?:\.\d+)*)\s*[:.\-\u2013\u2014]?\s*/i;

/** "Table 1 - Loan sizes" → "Table 1: Loan sizes" in the template's label style; the writer's numbers are kept. */
function normaliseCaption(children: ElementContent[], separator: string) {
  const first = children[0];
  if (first?.type !== "text") return;
  first.value = first.value.replace(CAPTION_LABEL_RE, (_m, lead: string, word: string, number: string) => {
    const label = `${word[0].toUpperCase()}${word.slice(1).toLowerCase()} ${number}${separator}`;
    return `${lead}${label} `;
  });
}

function transform(parent: Root | Element, ctx: Context) {
  const out: (RootContent | ElementContent)[] = [];
  for (const child of parent.children) {
    if (child.type !== "element") {
      out.push(child);
      continue;
    }
    if (child.tagName === "cite-slot") {
      out.push(...slotContent(child, ctx));
      continue;
    }
    // No links in print (the reference list carries DOIs); images are never fetched.
    if (child.tagName === "a") {
      transform(child, ctx);
      out.push(...child.children);
      continue;
    }
    if (child.tagName === "img") {
      const alt = typeof child.properties?.alt === "string" ? child.properties.alt : "";
      if (alt) out.push(text(alt));
      continue;
    }
    if (child.tagName === "p" && parent.type === "root") {
      const figure = figureElement(child, ctx);
      if (figure) {
        out.push(figure);
        continue;
      }
    }
    transform(child, ctx);
    if (child.tagName === "p" && parent.type === "root" && FIGURE_CAPTION_RE.test(textOf(child))) {
      normaliseCaption(child.children, ctx.captionSeparator);
      child.properties = { ...child.properties, className: ["figure-caption"] };
      ctx.figures.push(textOf(child).trim());
    }
    if (child.tagName === "table") {
      // "Table 1: …" written just before a table becomes its caption.
      let prevIndex = out.length - 1;
      while (prevIndex >= 0 && out[prevIndex].type === "text" && !(out[prevIndex] as Text).value.trim()) prevIndex--;
      const prev = out[prevIndex];
      if (prev && prev.type === "element" && prev.tagName === "p" && TABLE_CAPTION_RE.test(textOf(prev))) {
        out.splice(prevIndex, 1);
        normaliseCaption(prev.children, ctx.captionSeparator);
        child.children.unshift(el("caption", null, prev.children));
        ctx.tables.push(textOf(prev).trim());
      }
    }
    out.push(child);
  }
  parent.children = out as typeof parent.children;
}

export type BodyTree = { tree: Root; headings: Heading[]; chaptered: boolean; tables: string[]; figures: string[] };

/**
 * The document body as hast with print rules applied: citations as text, captions normalised, headings
 * numbered with chapter openers. `katex: false` keeps maths as its LaTeX source (`code.math-inline`,
 * `pre > code.math-display`) for formats that cannot show KaTeX.
 */
export function buildBodyTree(
  markdown: string,
  refs: Map<string, StoredReference>,
  layout: DocumentLayout,
  options: { katex: boolean; figures?: PrintFigure[] },
): BodyTree {
  const images = new Map((options.figures ?? []).map((f) => [f.id, f]));
  const { text: prepared, slots } = prepareMarkdown(numberFigures(numberTables(markdown, figureNumberingOf(layout)), images, figureNumberingOf(layout)));
  const { numbering, tables_and_figures } = layout.formatting;
  const ctx: Context = { slots, refs, tables: [], figures: [], captionSeparator: captionSeparator(tables_and_figures.caption_label_style), images, seen: new Set() };
  const base = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkSlots).use(remarkRehype);
  const processor = options.katex ? base.use(rehypeKatex, KATEX_OPTIONS) : base;
  const tree = processor.runSync(processor.parse(prepared)) as Root;
  transform(tree, ctx);
  applyTitleCase(tree, layout);
  const headings = collectHeadings(tree);
  const chaptered = numberHeadings(headings, { chapterStyle: numbering.chapter_style, sectionStyle: numbering.section_style, decorate: true, topLevelPeriod: numbering.top_level_period });
  if (numbering.fourth_level === "roman") numberRomanLevel(tree);
  return { tree, headings, chaptered, tables: ctx.tables, figures: ctx.figures };
}

const TITLE_CASED_TAG: Record<string, "h1" | "h2" | "h3" | "h4"> = { h2: "h1", h3: "h2", h4: "h3", h5: "h4", h6: "h4" };

/** Headings whose style says Title Case are set in it by code (small words stay lower case), whatever the writer typed. */
function applyTitleCase(tree: Root, layout: DocumentLayout) {
  const styles = layout.formatting.typography.headings;
  const walk = (parent: Root | Element) => {
    for (const child of parent.children) {
      if (child.type !== "element") continue;
      const style = TITLE_CASED_TAG[child.tagName];
      if (style && styles[style].case === "title" && !chapterOpener(textOf(child).trim()) && !REFERENCE_TITLE_RE.test(textOf(child).trim())) {
        for (const node of child.children) if (node.type === "text") node.value = toTitleCase(node.value);
      } else walk(child);
    }
  };
  walk(tree);
}

function renderMarkdown(markdown: string, refs: Map<string, StoredReference>, layout: DocumentLayout, figures?: PrintFigure[]) {
  const { tree, ...rest } = buildBodyTree(markdown, refs, layout, { katex: true, figures });
  const html = unified().use(rehypeStringify).stringify(tree);
  return { html, ...rest };
}

/* ---------------------------------------------------------------- title page */

/** A detail as escaped HTML; a missing one shows as its bracket placeholder. */
function detail(field: CoverField): string {
  return field.placeholder ? `<span class="placeholder">${escapeHtml(field.value)}</span>` : escapeHtml(field.value);
}

/** A run of title page text; placeholders are the bracketed details the student fills in. */
export type Segment = { text: string; placeholder?: boolean };
export type Line = Segment[];

const seg = (field: CoverField): Segment => ({ text: field.value, placeholder: field.placeholder });

/** "Department of Economics" and "Economics" both print once as "Department of Economics". */
function unit(prefix: string, field: CoverField): Line {
  if (field.placeholder) return [{ text: `${prefix} ` }, seg(field)];
  return [{ text: `${prefix} ${field.value.replace(new RegExp(`^${prefix}\\s+`, "i"), "")}` }];
}

const lineHtml = (line: Line) => line.map((s) => (s.placeholder ? `<span class="placeholder">${escapeHtml(s.text)}</span>` : escapeHtml(s.text))).join("");

const TITLE_CASE: Record<NonNullable<TitleBlock["case"]>, string> = { upper: "uppercase", title: "capitalize", "as-entered": "none" };
/** 24 pt or more after a block ends its group; groups are spread down the page. */
const GROUP_BREAK_PT = 24;

function blockStyle(block: TitleBlock): string {
  const rules: string[] = [];
  if (block.case && block.case !== "upper") rules.push(`text-transform:${TITLE_CASE[block.case]}`);
  if (block.bold === false) rules.push("font-weight:400");
  if (block.size_pt) rules.push(`font-size:${block.size_pt}pt`);
  if (block.spacing_after_pt !== undefined && block.spacing_after_pt < GROUP_BREAK_PT) rules.push(`margin-bottom:${block.spacing_after_pt}pt`);
  return rules.length ? ` style="${rules.join(";")}"` : "";
}

export const LONG_KINDS = new Set<LayoutKind>(["lit-review", "background", "it-report", "full-document"]);

/** Lines of one title page block; empty when the block has nothing to print. */
export function titleBlockLines(block: TitleBlock, cover: CoverPage, kind: LayoutKind): Line[] {
  const d = cover.details;
  const long = LONG_KINDS.has(kind);
  const plain = (text: string): Line => [{ text }];
  // A block with a label prints on one line, label first ("SUPERVISOR: Dr A. Eze").
  const labelled = (field: CoverField): Line[] => [[{ text: block.label ?? "" }, seg(field)]];
  switch (block.field) {
    case "title":
      return block.label !== undefined ? [[{ text: block.label }, { text: cover.title, placeholder: cover.titlePlaceholder }]] : [[{ text: cover.title, placeholder: cover.titlePlaceholder }]];
    case "custom_text":
      return block.text ? [fillSegments(block.text, cover)] : [];
    case "author":
      return block.label !== undefined ? labelled(d.student_name) : [[seg(d.student_name)]];
    case "matric_no":
      return block.label !== undefined ? labelled(d.matric_number) : [[{ text: `${F.regNo} ` }, seg(d.matric_number)]];
    case "course_code":
      return labelled(d.course_code);
    case "course_title":
      return labelled(d.course_title);
    case "submission_statement":
      if (!long) return [];
      if (kind === "it-report") return [plain(F.itReportLead), [seg(d.training_organization)], [seg(d.period)], plain(F.submittedToShort)];
      return [plain(F.submittedTo(cover.documentType))];
    case "degree_statement":
      if (!long) return [];
      return [
        d.programme.placeholder
          ? [{ text: F.partialFulfilment("") }, { text: F.degreePlaceholder, placeholder: true }]
          : plain(F.partialFulfilment(d.programme.value)),
      ];
    case "department":
      return [unit(F.departmentOf, d.department)];
    case "faculty":
      return [unit(F.facultyOf, d.faculty)];
    case "institution":
      return [[seg(d.institution)]];
    case "supervisor":
      if (block.label !== undefined) return labelled(d.supervisor);
      return long ? [plain(F.supervisedBy), [seg(d.supervisor)]] : [];
    case "month_year":
      return [plain(cover.monthYear)];
    case "session_year":
      return [plain(F.session(cover.session))];
    case "logo":
      return [];
  }
}

function titlePageHtml(cover: CoverPage, kind: LayoutKind, blocks: TitleBlock[], tocIds = false): string {
  const groups: string[][] = [[]];
  const short = !LONG_KINDS.has(kind);
  for (const block of blocks) {
    const lines = titleBlockLines(block, cover, kind).map(lineHtml);
    const style = blockStyle(block);
    const current = groups[groups.length - 1];
    if (block.field === "title") current.push(`<h1 class="tp-title"${style}>${lines[0]}</h1>`);
    else current.push(...lines.map((l) => `<p${style}>${l}</p>`));
    if (block.field === "title" && short) {
      current.push(`<p>${escapeHtml(cover.documentType)}</p>`);
      if (cover.question) groups.push([`<p>${escapeHtml(cover.question)}</p>`]);
    }
    if ((block.spacing_after_pt ?? 0) >= GROUP_BREAK_PT && current.length) groups.push([]);
  }
  const html = groups
    .filter((g) => g.length)
    .map((g) => `<div class="tp-block">${g.join("")}</div>`)
    .join("");
  return `<section class="title-page"${tocIds ? ' data-toc-id="front-title_page"' : ""}>${html}</section>`;
}

/* ---------------------------------------------------------------- preliminary pages */

function signOff(rows: { name: string; role: string }[]): string {
  return `<div class="sign-off">${rows
    .map(
      (r) =>
        `<div class="sign"><div><span class="sign-line"></span><p>${r.name}</p><p class="sign-role">${escapeHtml(r.role)}</p></div><div><span class="sign-line"></span><p>${escapeHtml(F.signatureDate)}</p></div></div>`,
    )
    .join("")}</div>`;
}

const frontPage = (heading: string, body: string, className = "", id?: string) =>
  `<section class="front${className ? ` ${className}` : ""}"${id ? ` data-toc-id="${escapeHtml(id)}"` : ""}><h2 class="front-title">${escapeHtml(heading)}</h2>${body}</section>`;

const placeholderParagraph = (value: string) => `<p class="placeholder">${escapeHtml(value)}</p>`;

/** `id` is the element the entry points to (its page is found there when the contents carry page numbers). */
type TocEntry = { level: 1 | 2 | 3; text: string; number: string | null; front?: boolean; id?: string };

function tocHtml(title: string, entries: TocEntry[], withPages = false): string {
  const items = entries
    .filter((e) => withPages || e.level < 3)
    .map((e) => {
      const label = `${e.number ? `<span class="hnum">${escapeHtml(e.number)}</span> ` : ""}${escapeHtml(e.text)}`;
      const cls = `toc-l${e.level}${e.front ? " toc-front" : ""}`;
      // The page cell starts empty: the PDF export fills it from the printed pages, so no number is ever invented.
      return withPages
        ? `<li class="${cls}"${e.id ? ` data-toc-for="${escapeHtml(e.id)}"` : ""}><span class="toc-text">${label}</span><span class="toc-page"></span></li>`
        : `<li class="${cls}">${label}</li>`;
    })
    .join("");
  return `<nav class="toc front${withPages ? " toc-paged" : ""}"><h2 class="front-title">${escapeHtml(title)}</h2><ol>${items}</ol></nav>`;
}

const listPage = (heading: string, items: string[]) =>
  frontPage(heading, `<ol class="caption-list">${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ol>`);

export const DEFAULT_TITLES: Partial<Record<FrontItem["type"], string>> = {
  declaration: F.pages.declaration,
  certification: F.pages.certification,
  approval_page: F.pages.approval,
  dedication: F.pages.dedication,
  acknowledgement: F.pages.acknowledgements,
  abstract: F.pages.abstract,
  table_of_contents: F.pages.contents,
  list_of_tables: F.pages.tables,
  list_of_figures: F.pages.figures,
  list_of_abbreviations: F.pages.abbreviations,
  list_of_appendices: F.pages.appendices,
};

type Parts = { headings: TocEntry[]; tables: string[]; figures: string[]; referencesTitle: string | null; appendicesTitle: string | null };

type SignRole = NonNullable<FrontItem["sign_off"]>[number];

/** Signature rows of a page: the item's own list, else the page's usual one. */
function signRows(item: FrontItem, d: CoverPage["details"], fallback: SignRole[]): { name: string; role: string }[] {
  return (item.sign_off ?? fallback).map((role) => ({
    name: role === "student" ? detail(d.student_name) : role === "supervisor" ? detail(d.supervisor) : escapeHtml(F.namePlaceholder),
    role: F.roles[role],
  }));
}

/** Marks a preliminary page as a contents target (`data-toc-id="front-<type>"`), whatever page builder made it. */
function withTocId(type: string, html: string, on: boolean): string {
  return !on ? html : html.replace(/^<(section|nav) /, `<$1 data-toc-id="front-${type}" `);
}

/** The template's preliminary pages in order. Lists of tables or figures appear only when the document has some. */
function frontMatterHtml(input: PrintInput, layout: DocumentLayout, parts: Parts): string {
  const d = input.cover.details;
  const written = input.frontContent ?? {};
  const abbreviations = input.kind === "it-report" ? abbreviationsOf(input.markdown) : [];
  const work = input.kind === "it-report" ? F.work.report : F.work.project;
  const department = d.department.placeholder ? detail(d.department) : escapeHtml(d.department.value.replace(/^department\s+of\s+/i, ""));
  const items = layout.front.filter((item) => {
    if (item.type === "list_of_tables") return parts.tables.length > 0;
    if (item.type === "list_of_figures") return parts.figures.length > 0;
    if (item.type === "list_of_abbreviations" && input.kind === "it-report") return abbreviations.length > 0;
    return item.type !== "cover_page" && item.type !== "title_page";
  });
  const titleOf = (item: FrontItem) => item.title ?? DEFAULT_TITLES[item.type] ?? F.pages.title;

  return items
    .map((item) => withTocId(item.type, ((): string => {
      const title = titleOf(item);
      switch (item.type) {
        case "declaration":
          return frontPage(
            title,
            `<p>${item.text ? lineHtml(fillSegments(item.text, input.cover)) : F.declarationText(work, detail(d.student_name), detail(d.matric_number), department, detail(d.institution))}</p>${signOff(
              signRows(item, d, ["student"]),
            )}`,
          );
        case "certification":
          return frontPage(
            title,
            `<p>${item.text ? lineHtml(fillSegments(item.text, input.cover)) : F.certificationText(work, detail(d.student_name), detail(d.matric_number), department, detail(d.institution))}</p>${signOff(
              signRows(item, d, ["supervisor", "hod", "external"]),
            )}`,
          );
        case "approval_page":
          return frontPage(
            title,
            `<p>${item.text ? lineHtml(fillSegments(item.text, input.cover)) : F.approvalText(work, department, detail(d.institution))}</p>${signOff(
              signRows(item, d, ["supervisor", "hod", "dean"]),
            )}`,
          );
        case "dedication":
          return frontPage(title, written.dedication ? plainParagraphs(written.dedication) : placeholderParagraph(F.dedicationPlaceholder), "dedication");
        case "acknowledgement":
          return frontPage(title, written.acknowledgement ? plainParagraphs(written.acknowledgement) : placeholderParagraph(F.acknowledgementsPlaceholder));
        case "abstract":
          if (written.abstract) {
            const keywords = written.keywords?.length && item.abstract_keywords !== false
              ? `<p class="keywords"><strong>${escapeHtml(F.keywords)}</strong> ${escapeHtml(written.keywords.join(", "))}</p>`
              : "";
            return frontPage(title, `${plainParagraphs(written.abstract)}${keywords}`);
          }
          return frontPage(
            title,
            `${placeholderParagraph(F.abstractPlaceholder)}${
              item.abstract_keywords === false
                ? ""
                : `<p class="keywords"><strong>${escapeHtml(F.keywords)}</strong> <span class="placeholder">${escapeHtml(F.keywordsPlaceholder)}</span></p>`
            }`,
          );
        case "table_of_contents": {
          const front: TocEntry[] = [
            ...(layout.titlePage ? [{ text: F.pages.title, id: "front-title_page" }] : []),
            ...items.map((i) => ({ text: titleOf(i), id: `front-${i.type}` })),
          ].map((t) => ({ level: 1 as const, text: t.text, number: null, front: true, id: t.id }));
          const refs: TocEntry[] = [
            ...(parts.referencesTitle ? [{ level: 1 as const, text: parts.referencesTitle, number: null, id: "refs" }] : []),
            ...(parts.appendicesTitle ? [{ level: 1 as const, text: parts.appendicesTitle, number: null, id: "appendices" }] : []),
          ];
          return tocHtml(title, [...front, ...parts.headings, ...refs], Boolean(layout.formatting.numbering.toc_page_numbers));
        }
        case "list_of_tables":
          return listPage(title, parts.tables);
        case "list_of_figures":
          return listPage(title, parts.figures);
        case "list_of_abbreviations":
          return frontPage(
            title,
            abbreviations.length
              ? abbreviations.map((a) => `<p class="abbreviation"><strong>${escapeHtml(a.short)}</strong>&emsp;${escapeHtml(a.full)}</p>`).join("")
              : placeholderParagraph(F.abbreviationsPlaceholder),
          );
        case "list_of_appendices":
          return frontPage(title, placeholderParagraph(F.appendicesPlaceholder));
        default:
          return frontPage(title, placeholderParagraph(F.customPlaceholder));
      }
    })(), Boolean(layout.formatting.numbering.toc_page_numbers)))
    .join("");
}

function appendicesTitle(layout: DocumentLayout): string {
  return layout.template.structure.back_matter.find((b) => b.type === "appendices")?.title ?? F.appendicesTitle;
}

function referencesHtml(list: PrintReference[], title: string, tocId = false): string {
  const items = list
    .map((r) => {
      const venue = r.parts.venue ? ` <em>${escapeHtml(r.parts.venue)}</em>${escapeHtml(r.parts.venueEnd ?? ".")}` : "";
      return `<li>${escapeHtml(r.parts.lead)}${venue}${escapeHtml(r.parts.tail)}</li>`;
    })
    .join("");
  return `<section class="references"${tocId ? ' id="refs"' : ""}><h2>${escapeHtml(title)}</h2><ul>${items}</ul></section>`;
}

/**
 * The IT report has its own "## References" chapter; when sources were cited it is replaced by the list
 * built from metadata, otherwise the writer's placeholder text is kept.
 */
function bodyMarkdown(kind: LayoutKind, markdown: string, hasCited: boolean): { markdown: string; appendReferences: boolean } {
  if (kind === "full-document" || !CHAPTER_KINDS.has(kind)) return { markdown, appendReferences: hasCited };
  if (!hasCited) return { markdown, appendReferences: false };
  const report = splitChapters(markdown);
  return {
    markdown: joinChapters({ ...report, chapters: report.chapters.filter((c) => c.number != null) }),
    appendReferences: true,
  };
}

/** Keys of cited sources in order of first citation. */
export function appearanceOrder(markdown: string): string[] {
  const seen = new Set<string>();
  for (const m of markdown.matchAll(CITE_TOKEN_RE)) for (const r of parseCiteToken(m[1]).refs) seen.add(r.paperId);
  return [...seen];
}

/* ---------------------------------------------------------------- CSS */

const HEADING_CASE: Record<HeadingStyle["case"], string> = { upper: "uppercase", title: "capitalize", sentence: "none" };

function headingRule(selector: string, h: HeadingStyle): string {
  return `${selector} { font-size: ${h.size_pt}pt; font-weight: ${h.bold ? 700 : 400}; font-style: ${h.italic ? "italic" : "normal"}; text-transform: ${HEADING_CASE[h.case]}; text-align: ${h.alignment}; margin: ${h.space_before_pt}pt 0 ${h.space_after_pt}pt; }`;
}

const breakRule = (selector: string, on: boolean) => `${selector} { break-before: ${on ? "page" : "auto"}; page-break-before: ${on ? "always" : "auto"}; }`;

/** Everything the template decides, as CSS placed after `PRINT_CSS`. */
export function formatCss(layout: DocumentLayout): string {
  const f = layout.formatting;
  const margins = pageMarginsCm(f);
  const size = PAGE_SIZE_CM[f.page.size];
  const content = size.height - margins.top - margins.bottom - 0.4;
  const h = f.typography.headings;
  const indent = `${f.typography.first_line_indent_cm}cm`;
  const align = f.typography.alignment === "justified" ? "justify" : "left";
  const hangCm = f.citation.hanging_indent_cm ?? 1.27;
  const hanging = f.citation.hanging_indent ? `padding-left: ${hangCm}cm; text-indent: -${hangCm}cm;` : "padding-left: 0; text-indent: 0;";
  const tf = f.tables_and_figures;
  const threeLine = tf.table_style === "three-line";
  return [
    `@page { size: ${f.page.size}; }`,
    `:root { --doc-font: ${fontStack(f.typography.body_font).stack}; --doc-size: ${f.typography.body_size_pt}pt; --doc-leading: ${lineHeightOf(f)}; --page-content: ${content.toFixed(2)}cm; }`,
    `p { margin: 0 0 ${f.spacing.paragraph_after_pt}pt; text-align: ${align}; text-indent: ${indent}; }`,
    `li { text-align: ${align}; }`,
    headingRule(".chapter, .doc-title, .front-title, .references > h2", h.chapter_title),
    headingRule("main h1:not(.doc-title), main h2:not(.chapter)", h.h1),
    headingRule("main h3", h.h2),
    headingRule("main h4", h.h3),
    headingRule("main h5, main h6", h.h4),
    breakRule("main > .chapter, .references", h.chapter_title.page_break_before),
    ...(h.h1.page_break_before ? [breakRule("main h2:not(.chapter)", true)] : []),
    `blockquote { line-height: ${cssLineHeight(f.spacing.block_quote_line_spacing)}; }`,
    `caption { caption-side: ${tf.table_caption_position === "below" ? "bottom" : "top"}; font-size: ${tf.caption_font_size_pt}pt; padding: ${tf.table_caption_position === "below" ? "6pt 0 0" : "0 0 6pt"}; }`,
    `.figure-caption { font-size: ${tf.caption_font_size_pt}pt; }`,
    `.references li { line-height: ${cssLineHeight(f.spacing.reference_line_spacing)}; ${hanging} }`,
    ...(tf.table_caption_align === "left" ? ["caption { text-align: left; }"] : []),
    ...(tf.table_on_own_page ? ["main table { break-before: page; page-break-before: always; }"] : []),
    // Three horizontal rules only: above and below the column headings, and at the foot; no vertical lines.
    ...(threeLine
      ? [
          "th, td { border: 0; }",
          "thead tr:first-child th, thead tr:first-child td { border-top: 0.75pt solid #000; }",
          "thead tr:last-child th, thead tr:last-child td { border-bottom: 0.75pt solid #000; }",
          "tbody tr:last-child td { border-bottom: 0.75pt solid #000; }",
        ]
      : []),
  ].join("\n");
}

/**
 * Fixed document styles: title page, preliminary pages, sign-off lines, contents, lists, tables, maths,
 * and the two print parts. Values the template decides come from `formatCss`, placed after this.
 */
export const PRINT_CSS = `
html { font-size: var(--doc-size, 12pt); background: #fff; }
body { margin: 0; color: #000; font-family: var(--doc-font, 'Times New Roman', Tinos, Times, serif); line-height: var(--doc-leading, 1.5); font-kerning: normal; }
p, li { orphans: 3; widows: 3; }
p { hyphens: manual; }
h1, h2, h3, h4, h5, h6 { line-height: var(--doc-leading, 1.5); break-after: avoid; page-break-after: avoid; }
.hnum { font-variant-numeric: tabular-nums; margin-right: 0.35em; }
.page-break, .title-page, .front, .toc, .doc-title, .references, .appendices { break-before: page; page-break-before: always; }
.part-front + .part-body { break-before: page; page-break-before: always; }
.part:first-child > :first-child, .part:first-child > main:first-child > :first-child { break-before: auto; page-break-before: auto; }
body[data-part="front"] .part-body, body[data-part="body"] .part-front { display: none; }
body[data-part="body"] .part-body, body[data-part="body"] .part-body > main:first-child > :first-child { break-before: auto; page-break-before: auto; }
.chapter span { display: block; }
.chapter-inline span { display: inline; }
.chapter-inline .chapter-no { margin-right: 0.5em; }
.title-page { min-height: var(--page-content, 24.6cm); display: flex; flex-direction: column; justify-content: space-between; text-align: center; text-transform: uppercase; font-weight: 700; line-height: 1.5; }
.title-page p { text-align: center; text-indent: 0; margin: 0; }
.tp-title { text-align: center; font-size: 1em; margin: 0; line-height: 1.5; }
.placeholder { color: #444; font-style: italic; }
.title-page .placeholder { font-style: normal; }
.front p { text-indent: 0; }
.dedication p { text-align: center; }
.keywords { margin-top: 12pt; text-indent: 0; }
.sign-off { margin-top: 24pt; }
.sign { display: flex; justify-content: space-between; gap: 0.6in; margin: 30pt 0 0; break-inside: avoid; }
.sign > div { flex: 1; }
.sign p { margin: 0; text-indent: 0; text-align: left; line-height: 1.4; }
.sign-line { display: block; border-bottom: 0.75pt solid #000; height: 22pt; margin-bottom: 4pt; }
.toc ol, .caption-list { list-style: none; padding: 0; margin: 0; }
.toc li, .caption-list li { text-indent: 0; margin: 0; text-align: left; }
.toc .toc-l1:not(.toc-front) { font-weight: 700; text-transform: uppercase; }
.toc .toc-l2 { padding-left: 0.5in; }
.toc .toc-l3 { padding-left: 1in; }
.toc-paged li { display: flex; justify-content: space-between; gap: 1em; }
.toc-paged .toc-text { flex: 1; }
.toc-paged .toc-page { white-space: nowrap; }
.toc-paged .toc-l2:not(.toc-front) { font-weight: 700; text-transform: uppercase; padding-left: 0.5cm; }
.toc-paged .toc-l3 { font-weight: 700; padding-left: 1cm; }
ul, ol { padding-left: 0.5in; margin: 6pt 0; }
li { margin: 3pt 0; }
li p { text-indent: 0; margin: 0; }
blockquote { margin: 6pt 0.5in; }
blockquote p { text-indent: 0; }
code { font-family: Consolas, 'Courier New', monospace; font-size: 0.9em; }
pre { white-space: pre-wrap; padding: 0.4em 0; font-size: 0.9em; line-height: 1.4; }
hr { border: 0; border-top: 0.5pt solid #777; margin: 12pt 0; }
table { border-collapse: collapse; width: 100%; margin: 6pt 0 12pt; line-height: 1.3; }
caption { text-align: center; font-weight: 700; line-height: var(--doc-leading, 1.5); }
th, td { border: 0.75pt solid #000; padding: 3pt 5pt; vertical-align: top; text-align: left; }
th { font-weight: 700; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
td p, th p { text-indent: 0; margin: 0; text-align: left; }
.figure-caption { text-align: center; text-indent: 0; }
.figure-image { text-align: center; text-indent: 0; margin: 12pt 0 4pt; break-inside: avoid; page-break-inside: avoid; }
.figure-image img { max-width: 100%; max-height: 18cm; }
.figure-placeholder { border: 1px dashed #888; padding: 24pt 12pt; color: #555; font-style: italic; }
.katex { font-size: 1.05em; }
.katex-display { margin: 6pt 0; break-inside: avoid; text-indent: 0; }
.source-label { font-style: italic; }
.references ul { list-style: none; padding: 0; margin: 0; }
.references li { margin: 0 0 6pt; text-align: justify; overflow-wrap: anywhere; }
.disclosure { margin-top: 24pt; padding-top: 6pt; border-top: 0.5pt solid #777; font-size: 0.85em; line-height: 1.4; text-indent: 0; text-align: left; }
`;

const CSP = "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:";

export type PrintDocument = {
  html: string;
  /** Preliminary part present: printed separately so the body can restart at page 1. */
  hasFront: boolean;
  /** How `renderPdf` prints and numbers the pages. */
  print: PrintSettings;
};

export type PrintSettings = {
  size: "A4" | "Letter";
  marginsCm: { top: number; right: number; bottom: number; left: number };
  restart: boolean;
  /** The contents carry page numbers read from the printed pages (see `renderPdf`). */
  tocPages: boolean;
  paginate: PaginateOptions;
};

export function printSettings(layout: DocumentLayout): PrintSettings {
  const f = layout.formatting;
  const marginsCm = pageMarginsCm(f);
  return {
    size: f.page.size,
    marginsCm,
    restart: f.numbering.restart_page_numbers_at_chapter_one,
    tocPages: Boolean(f.numbering.toc_page_numbers),
    paginate: {
      frontNumbers: f.numbering.front_matter_pages,
      position: f.numbering.page_number_position,
      titlePage: layout.titlePage,
      marginsCm,
      sizePt: f.typography.body_size_pt,
      sans: fontStack(f.typography.body_font).sans,
      headerText: f.header_footer.header_text,
      footerText: f.header_footer.footer_text,
    },
  };
}

/**
 * `assetCss` (the serif font) is always embedded; `sansCss` only when the template asks for a sans font;
 * `mathCss` (KaTeX styles and fonts, the largest part) only when the rendered document contains maths,
 * which keeps most exports small for the browser to parse.
 */
/** What every export format shares: the layout, the cited reference list and the body text. */
export function preparePrint(input: PrintInput) {
  const layout = input.layout ?? resolveLayout({ kind: input.kind, citationStyle: input.style });
  const f = layout.formatting;
  const refMap = new Map(
    input.references.map((r): [string, StoredReference] => [
      r.key,
      { paperId: r.key, inText: r.inText, text: "", title: "", doi: null, url: null, basis: r.basis, cited: r.cited },
    ]),
  );
  const list = referenceList(input.references, f.citation.sort_order === "order-of-appearance" || isNumericStyle(input.style) ? appearanceOrder(input.markdown) : undefined);
  const body = bodyMarkdown(input.kind, input.markdown, list.length > 0);
  const docTitle = input.kind === "qa" && input.cover.question ? input.cover.question : input.cover.documentType;
  return {
    layout,
    refMap,
    list,
    body,
    docTitle,
    referencesTitle: f.citation.reference_list_title,
    appendicesTitle: input.appendices ? appendicesTitle(layout) : null,
  };
}

export function buildPrintDocument(input: PrintInput, options: { assetCss?: string; sansCss?: string; mathCss?: string } = {}): PrintDocument {
  const { layout, refMap, list, body, docTitle, referencesTitle } = preparePrint(input);
  const f = layout.formatting;
  const { html, headings, chaptered, tables, figures } = renderMarkdown(body.markdown, refMap, layout, input.figures);
  const css = [
    options.assetCss ?? "",
    fontStack(f.typography.body_font).sans ? (options.sansCss ?? "") : "",
    options.mathCss && html.includes('class="katex') ? options.mathCss : "",
    PRINT_CSS,
    formatCss(layout),
  ].join("\n");
  const front = [
    layout.titlePage ? titlePageHtml(input.cover, input.kind, f.title_page.blocks, Boolean(f.numbering.toc_page_numbers)) : "",
    frontMatterHtml(input, layout, {
      headings: headings.map((h) => ({ level: h.level, text: h.text, number: h.number, id: h.id })),
      tables,
      figures,
      referencesTitle: body.appendReferences ? referencesTitle : null,
      appendicesTitle: input.appendices ? appendicesTitle(layout) : null,
    }),
  ].join("");
  const out = [
    "<!DOCTYPE html>",
    `<html lang="${escapeHtml(f.language)}"><head><meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    `<title>${escapeHtml(`${input.cover.title} \u2013 ${input.cover.documentType}`)}</title>`,
    `<style>${css}</style>`,
    "</head><body>",
    front ? `<div class="part part-front">${front}</div>` : "",
    '<div class="part part-body">',
    `<main>${chaptered ? "" : `<h1 class="doc-title">${escapeHtml(docTitle)}</h1>`}${html}</main>`,
    body.appendReferences ? referencesHtml(list, referencesTitle, Boolean(f.numbering.toc_page_numbers)) : "",
    input.appendices ? `<section class="appendices"${f.numbering.toc_page_numbers ? ' id="appendices"' : ""}><h2>${escapeHtml(appendicesTitle(layout))}</h2>${placeholderParagraph(F.appendixPlaceholder)}</section>` : "",
    `<p class="disclosure">${escapeHtml(OUTPUT_COPY.disclosure)}</p>`,
    "</div>",
    "</body></html>",
  ].join("");
  return { html: out, hasFront: Boolean(front), print: printSettings(layout) };
}

export function buildPrintHtml(input: PrintInput, options: { assetCss?: string; sansCss?: string; mathCss?: string } = {}): string {
  return buildPrintDocument(input, options).html;
}
