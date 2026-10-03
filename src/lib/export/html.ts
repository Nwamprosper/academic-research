/**
 * Standalone print HTML for a PDF export. The stored draft goes through the same Markdown + KaTeX pipeline
 * as the output page (`prepareMarkdown`, `remarkSlots`, GFM, remark-math, rehype-katex), rendered to a
 * static string: citations become plain author-year text (no links or hover cards), raw HTML in the text
 * is dropped, and every value inserted here is escaped. Pure: fonts and KaTeX styles are passed in.
 *
 * Layout follows the document format (`format.ts`): a formal title page, preliminary pages each on their
 * own page, chapters opening on a new page, and references on their own page.
 */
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
import { splitChapters, joinChapters } from "@/lib/it-report/report";
import { prepareMarkdown, remarkSlots, type Slot } from "@/lib/generation/markdown";
import { citeText } from "@/lib/generation/plain";
import { CHAPTER_KINDS, parseCiteToken, type OutputKind, type StoredReference } from "@/lib/generation/types";
import type { CoverField, CoverPage } from "./cover";
import { chapterOpener, resolveFormat, type DocumentFormat } from "./format";
import { referenceList, type PrintReference } from "./references";

export type PrintInput = {
  cover: CoverPage;
  kind: OutputKind;
  /** Stored display content (`Generation.content`, with cite tokens). */
  markdown: string;
  /** Every reference of the output in the chosen style (cited and not). */
  references: PrintReference[];
  style: CitationStyleId;
  /** Layout; the standard format for the work type when omitted. */
  format?: DocumentFormat;
};

const F = EXPORT_COPY.formal;
const KATEX_OPTIONS = { throwOnError: false, strict: "ignore", errorColor: "#b00020" } as const;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function textOf(node: RootContent | ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map(textOf).join("");
  return "";
}

const text = (value: string): Text => ({ type: "text", value });
const el = (tagName: string, className: string | null, children: ElementContent[]): Element => ({
  type: "element",
  tagName,
  properties: className ? { className: [className] } : {},
  children,
});

type Heading = { node: Element; level: 1 | 2 | 3; text: string; id: string; number: string | null };

type Context = { slots: Slot[]; refs: Map<string, StoredReference>; headings: Heading[]; tables: string[]; figures: string[] };

/** Cite and summary-source slots become plain text; live markers (never stored) are dropped. */
function slotContent(node: Element, ctx: Context): ElementContent[] {
  const slot = ctx.slots[Number(node.properties?.dataSlot)];
  if (!slot) return [];
  if (slot.kind === "cite") return [text(citeText(parseCiteToken(slot.body), ctx.refs))];
  if (slot.kind === "paper") {
    const ref = ctx.refs.get(slot.body);
    return ref ? [el("span", "source-label", [text(ref.inText)])] : [];
  }
  return [];
}

const TABLE_CAPTION_RE = /^\s*Table\s+\d+/i;
const FIGURE_CAPTION_RE = /^\s*Figure\s+\d+(\.\d+)*\s*[:.\-\u2013]/i;
const HEADING_LEVEL: Record<string, Heading["level"]> = { h1: 1, h2: 1, h3: 2, h4: 3 };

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
    transform(child, ctx);
    const level = HEADING_LEVEL[child.tagName];
    if (level) ctx.headings.push({ node: child, level, text: textOf(child).trim(), id: "", number: null });
    if (child.tagName === "p" && parent.type === "root" && FIGURE_CAPTION_RE.test(textOf(child))) {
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
        child.children.unshift(el("caption", null, prev.children));
        ctx.tables.push(textOf(prev).trim());
      }
    }
    out.push(child);
  }
  parent.children = out as typeof parent.children;
}

const NUMBERED_RE = /^(chapter\s+\d+\b|\d+(\.\d+)*[.)]?\s)/i;
const OWN_NUMBER_RE = /^(\d+(?:\.\d+)*)[.)]?\s/;
const REFERENCES_RE = /^references$/i;

function addNumber(h: Heading, number: string) {
  h.number = number;
  h.node.children.unshift(el("span", "hnum", [text(number)]), text(" "));
}

/**
 * A chaptered document ("## Chapter 3: …") gets centred chapter openers and sections numbered by chapter
 * (3.1, 3.1.1) unless the writer already numbered them. Other documents get 1, 1.1, 1.1.1 unless any
 * heading is already numbered.
 */
function numberHeadings(headings: Heading[]) {
  headings.forEach((h, i) => {
    h.id = `sec-${i + 1}`;
    h.node.properties = { ...h.node.properties, id: h.id };
  });
  const chaptered = headings.some((h) => h.level === 1 && chapterOpener(h.text));
  if (chaptered) {
    let chapter = 0;
    let section = 0;
    let sub = 0;
    for (const h of headings) {
      if (h.level === 1) {
        const opener = chapterOpener(h.text);
        chapter = opener?.number ?? 0;
        section = sub = 0;
        if (opener) {
          h.node.properties = { ...h.node.properties, className: ["chapter"] };
          h.node.children = [el("span", "chapter-no", [text(opener.label)]), ...(opener.title ? [el("span", "chapter-title", [text(opener.title)])] : [])];
          h.text = opener.title ? `${opener.label}: ${opener.title}` : opener.label;
        } else if (REFERENCES_RE.test(h.text)) {
          h.node.properties = { ...h.node.properties, className: ["chapter"] };
        }
        continue;
      }
      if (!chapter) continue;
      const own = h.text.match(OWN_NUMBER_RE)?.[1].split(".").map(Number);
      if (h.level === 2) {
        section = own?.[1] ?? section + 1;
        sub = 0;
      } else {
        sub = own?.[2] ?? sub + 1;
      }
      if (!own) addNumber(h, h.level === 2 ? `${chapter}.${section}` : `${chapter}.${section || 1}.${sub}`);
    }
    return;
  }
  if (headings.some((h) => NUMBERED_RE.test(h.text))) return;
  let major = 0;
  let minor = 0;
  let sub = 0;
  for (const h of headings) {
    if (REFERENCES_RE.test(h.text)) continue;
    if (h.level === 1) {
      major++;
      minor = sub = 0;
      addNumber(h, String(major));
    } else if (h.level === 2) {
      minor++;
      sub = 0;
      addNumber(h, major ? `${major}.${minor}` : String(minor));
    } else {
      sub++;
      addNumber(h, [major, minor, sub].filter(Boolean).join("."));
    }
  }
}

function renderMarkdown(markdown: string, refs: Map<string, StoredReference>) {
  const { text: prepared, slots } = prepareMarkdown(markdown);
  const ctx: Context = { slots, refs, headings: [], tables: [], figures: [] };
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkSlots)
    .use(remarkRehype)
    .use(rehypeKatex, KATEX_OPTIONS)
    .use(() => (tree: Root) => {
      transform(tree, ctx);
      numberHeadings(ctx.headings);
    })
    .use(rehypeStringify);
  const html = String(processor.processSync(prepared));
  return { html, headings: ctx.headings, tables: ctx.tables, figures: ctx.figures };
}

/** A detail as escaped HTML; a missing one shows as its bracket placeholder. */
function detail(field: CoverField): string {
  return field.placeholder ? `<span class="placeholder">${escapeHtml(field.value)}</span>` : escapeHtml(field.value);
}

/** "Department of Economics" and "Economics" both print once as "Department of Economics". */
function unit(prefix: string, field: CoverField): string {
  if (field.placeholder) return `${escapeHtml(prefix)} ${detail(field)}`;
  const value = field.value.replace(new RegExp(`^${prefix}\\s+`, "i"), "");
  return `${escapeHtml(prefix)} ${escapeHtml(value)}`;
}

const line = (html: string) => `<p>${html}</p>`;
const block = (lines: string[]) => `<div class="tp-block">${lines.join("")}</div>`;

function titlePageHtml(cover: CoverPage, kind: OutputKind): string {
  const d = cover.details;
  const title = `<h1 class="tp-title">${cover.titlePlaceholder ? `<span class="placeholder">${escapeHtml(cover.title)}</span>` : escapeHtml(cover.title)}</h1>`;
  const author = block([line(escapeHtml(F.by)), line(detail(d.student_name)), line(`${escapeHtml(F.regNo)} ${detail(d.matric_number)}`)]);
  const school = [line(unit(F.departmentOf, d.department)), line(unit(F.facultyOf, d.faculty)), line(detail(d.institution))];
  const programme = d.programme.placeholder ? F.degreePlaceholder : d.programme.value;
  const date = block([line(escapeHtml(cover.monthYear))]);
  if (kind === "summary" || kind === "presentation" || kind === "qa") {
    const question = cover.question ? block([line(escapeHtml(cover.question))]) : "";
    return `<section class="title-page">${block([title, line(escapeHtml(cover.documentType))])}${question}${author}${block(school)}${date}</section>`;
  }
  const lead =
    kind === "it-report"
      ? block([line(escapeHtml(F.itReportLead)), line(detail(d.training_organization)), line(detail(d.period)), line(escapeHtml(F.submittedToShort)), ...school])
      : block([line(escapeHtml(F.submittedTo(cover.documentType))), ...school]);
  return `<section class="title-page">${block([title])}${author}${lead}${block([
    line(d.programme.placeholder ? escapeHtml(F.partialFulfilment("")) + `<span class="placeholder">${escapeHtml(programme)}</span>` : escapeHtml(F.partialFulfilment(programme))),
  ])}${block([line(escapeHtml(F.supervisedBy)), line(detail(d.supervisor))])}${date}</section>`;
}

function signOff(rows: { name: string; role: string }[]): string {
  return `<div class="sign-off">${rows
    .map(
      (r) =>
        `<div class="sign"><div><span class="sign-line"></span><p>${r.name}</p><p class="sign-role">${escapeHtml(r.role)}</p></div><div><span class="sign-line"></span><p>${escapeHtml(F.signatureDate)}</p></div></div>`,
    )
    .join("")}</div>`;
}

const frontPage = (heading: string, body: string, className = "") =>
  `<section class="front${className ? ` ${className}` : ""}"><h2 class="front-title">${escapeHtml(heading)}</h2>${body}</section>`;

const placeholderParagraph = (value: string) => `<p class="placeholder">${escapeHtml(value)}</p>`;

type TocEntry = { level: 1 | 2 | 3; text: string; number: string | null; front?: boolean };

function tocHtml(entries: TocEntry[]): string {
  const items = entries
    .filter((e) => e.level < 3)
    .map(
      (e) =>
        `<li class="toc-l${e.level}${e.front ? " toc-front" : ""}">${e.number ? `<span class="hnum">${escapeHtml(e.number)}</span> ` : ""}${escapeHtml(e.text)}</li>`,
    )
    .join("");
  return `<nav class="toc front"><h2 class="front-title">${escapeHtml(F.pages.contents)}</h2><ol>${items}</ol></nav>`;
}

const listPage = (heading: string, items: string[]) =>
  frontPage(heading, `<ol class="caption-list">${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ol>`);

function frontMatterHtml(
  input: PrintInput,
  format: DocumentFormat,
  parts: { headings: TocEntry[]; tables: string[]; figures: string[]; references: boolean },
): string {
  const d = input.cover.details;
  const work = input.kind === "it-report" ? F.work.report : F.work.project;
  const department = d.department.placeholder ? detail(d.department) : escapeHtml(d.department.value.replace(/^department\s+of\s+/i, ""));
  const pages: string[] = [];
  const has = (page: keyof DocumentFormat["front"]) => format.front[page];
  const tables = has("tables") && parts.tables.length > 0;
  const figures = has("figures") && parts.figures.length > 0;
  if (has("certification")) {
    const body = F.certificationText(work, detail(d.student_name), detail(d.matric_number), department, detail(d.institution));
    pages.push(
      frontPage(
        F.pages.certification,
        `<p>${body}</p>${signOff([
          { name: detail(d.supervisor), role: F.roles.supervisor },
          { name: escapeHtml(F.namePlaceholder), role: F.roles.hod },
          { name: escapeHtml(F.namePlaceholder), role: F.roles.external },
        ])}`,
      ),
    );
  }
  if (has("approval")) {
    const body = F.approvalText(work, department, detail(d.institution));
    pages.push(
      frontPage(
        F.pages.approval,
        `<p>${body}</p>${signOff([
          { name: detail(d.supervisor), role: F.roles.supervisor },
          { name: escapeHtml(F.namePlaceholder), role: F.roles.hod },
          { name: escapeHtml(F.namePlaceholder), role: F.roles.dean },
        ])}`,
      ),
    );
  }
  if (has("dedication")) pages.push(frontPage(F.pages.dedication, placeholderParagraph(F.dedicationPlaceholder), "dedication"));
  if (has("acknowledgements")) pages.push(frontPage(F.pages.acknowledgements, placeholderParagraph(F.acknowledgementsPlaceholder)));
  if (has("abstract")) {
    pages.push(
      frontPage(
        F.pages.abstract,
        `${placeholderParagraph(F.abstractPlaceholder)}<p class="keywords"><strong>${escapeHtml(F.keywords)}</strong> <span class="placeholder">${escapeHtml(F.keywordsPlaceholder)}</span></p>`,
      ),
    );
  }
  if (has("contents")) {
    const front: TocEntry[] = [
      ...(format.titlePage ? [F.pages.title] : []),
      ...(has("certification") ? [F.pages.certification] : []),
      ...(has("approval") ? [F.pages.approval] : []),
      ...(has("dedication") ? [F.pages.dedication] : []),
      ...(has("acknowledgements") ? [F.pages.acknowledgements] : []),
      ...(has("abstract") ? [F.pages.abstract] : []),
      F.pages.contents,
      ...(tables ? [F.pages.tables] : []),
      ...(figures ? [F.pages.figures] : []),
    ].map((t) => ({ level: 1 as const, text: t, number: null, front: true }));
    const refs: TocEntry[] = parts.references ? [{ level: 1, text: EXPORT_COPY.references, number: null }] : [];
    pages.push(tocHtml([...front, ...parts.headings, ...refs]));
  }
  if (tables) pages.push(listPage(F.pages.tables, parts.tables));
  if (figures) pages.push(listPage(F.pages.figures, parts.figures));
  return pages.join("");
}

function referencesHtml(list: PrintReference[]): string {
  const items = list
    .map((r) => {
      const venue = r.parts.venue ? ` <em>${escapeHtml(r.parts.venue)}</em>.` : "";
      return `<li>${escapeHtml(r.parts.lead)}${venue}${escapeHtml(r.parts.tail)}</li>`;
    })
    .join("");
  return `<section class="references"><h2>${escapeHtml(EXPORT_COPY.references)}</h2><ul>${items}</ul></section>`;
}

/**
 * The IT report has its own "## References" chapter; when sources were cited it is replaced by the list
 * built from metadata, otherwise the writer's placeholder text is kept.
 */
function bodyMarkdown(kind: OutputKind, markdown: string, hasCited: boolean): { markdown: string; appendReferences: boolean } {
  if (!CHAPTER_KINDS.has(kind)) return { markdown, appendReferences: hasCited };
  if (!hasCited) return { markdown, appendReferences: false };
  const report = splitChapters(markdown);
  return {
    markdown: joinChapters({ ...report, chapters: report.chapters.filter((c) => c.number != null) }),
    appendReferences: true,
  };
}

const FONT_STACK: Record<DocumentFormat["font"], string> = {
  times: "'Times New Roman', Tinos, Times, serif",
  arial: "Arial, Arimo, Helvetica, sans-serif",
};

const PAGE_HEIGHT_IN: Record<DocumentFormat["page"], number> = { Letter: 11, A4: 11.69 };

/** Page size, type and spacing of the document format as CSS variables for `PRINT_CSS`. */
export function formatCss(format: DocumentFormat): string {
  const content = PAGE_HEIGHT_IN[format.page] - format.margins.top - format.margins.bottom - 0.15;
  return `@page { size: ${format.page}; }
:root { --doc-font: ${FONT_STACK[format.font]}; --doc-size: ${format.sizePt}pt; --doc-leading: ${format.lineHeight}; --page-content: ${content.toFixed(2)}in; }`;
}

/**
 * Document styles of the standard format: justified text, first-line indents, 6 pt around paragraphs,
 * 12 pt bold headings, centred chapter openers, bold centred table captions above tables, figure
 * captions below, and references on their own page. Page size, type and spacing come from `formatCss`.
 */
export const PRINT_CSS = `
html { font-size: var(--doc-size, 12pt); background: #fff; }
body { margin: 0; color: #000; font-family: var(--doc-font, 'Times New Roman', Tinos, Times, serif); line-height: var(--doc-leading, 2); font-kerning: normal; }
p, li { orphans: 3; widows: 3; }
p { margin: 6pt 0; text-align: justify; text-indent: 0.5in; hyphens: manual; }
h1, h2, h3, h4, h5, h6 { font-size: 1em; font-weight: 700; line-height: var(--doc-leading, 2); margin: 6pt 0; break-after: avoid; page-break-after: avoid; text-align: left; }
.hnum { font-variant-numeric: tabular-nums; margin-right: 0.35em; }
.page-break, .title-page, .front, .toc, main > .chapter, .doc-title, .references { break-before: page; page-break-before: always; }
body > :first-child, body > main:first-child > :first-child { break-before: auto; page-break-before: auto; }
.chapter, .doc-title, .front-title, .references h2 { text-align: center; text-transform: uppercase; margin: 0 0 12pt; }
.chapter span { display: block; }
.title-page { min-height: var(--page-content, 8.85in); display: flex; flex-direction: column; justify-content: space-between; text-align: center; text-transform: uppercase; font-weight: 700; line-height: 1.5; }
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
.toc li, .caption-list li { text-indent: 0; margin: 0; }
.toc .toc-l1:not(.toc-front) { font-weight: 700; text-transform: uppercase; }
.toc .toc-l2 { padding-left: 0.5in; }
ul, ol { padding-left: 0.5in; margin: 6pt 0; }
li { margin: 3pt 0; text-align: justify; }
li p { text-indent: 0; margin: 0; }
blockquote { margin: 6pt 0.5in; }
blockquote p { text-indent: 0; }
code { font-family: Consolas, 'Courier New', monospace; font-size: 0.9em; }
pre { white-space: pre-wrap; padding: 0.4em 0; font-size: 0.9em; line-height: 1.4; }
hr { border: 0; border-top: 0.5pt solid #777; margin: 12pt 0; }
table { border-collapse: collapse; width: 100%; margin: 6pt 0 12pt; line-height: 1.3; }
caption { caption-side: top; text-align: center; font-weight: 700; padding: 0 0 6pt; line-height: var(--doc-leading, 2); }
th, td { border: 0.75pt solid #000; padding: 3pt 5pt; vertical-align: top; text-align: left; }
th { font-weight: 700; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
td p, th p { text-indent: 0; margin: 0; text-align: left; }
.figure-caption { text-align: center; text-indent: 0; }
.katex { font-size: 1.05em; }
.katex-display { margin: 6pt 0; break-inside: avoid; text-indent: 0; }
.source-label { font-style: italic; }
.references ul { list-style: none; padding: 0; margin: 0; }
.references li { padding-left: 0.5in; text-indent: -0.5in; margin: 6pt 0; text-align: justify; overflow-wrap: anywhere; }
.disclosure { margin-top: 24pt; padding-top: 6pt; border-top: 0.5pt solid #777; font-size: 0.85em; line-height: 1.4; text-indent: 0; text-align: left; }
`;

const CSP = "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:";

/**
 * `assetCss` (the serif font) is always embedded; `sansCss` only when the format asks for a sans font;
 * `mathCss` (KaTeX styles and fonts, the largest part) only when the rendered document contains maths,
 * which keeps most exports small for the browser to parse.
 */
export function buildPrintHtml(input: PrintInput, options: { assetCss?: string; sansCss?: string; mathCss?: string } = {}): string {
  const format = input.format ?? resolveFormat(input.kind);
  const refMap = new Map(
    input.references.map((r): [string, StoredReference] => [
      r.key,
      { paperId: r.key, inText: r.inText, text: "", title: "", doi: null, url: null, basis: r.basis, cited: r.cited },
    ]),
  );
  const list = referenceList(input.references);
  const body = bodyMarkdown(input.kind, input.markdown, list.length > 0);
  const { html, headings, tables, figures } = renderMarkdown(body.markdown, refMap);
  const chaptered = headings.some((h) => h.node.properties?.className && String(h.node.properties.className).includes("chapter"));
  const docTitle = input.kind === "qa" && input.cover.question ? input.cover.question : input.cover.documentType;
  const css = [
    options.assetCss ?? "",
    format.font === "arial" ? (options.sansCss ?? "") : "",
    options.mathCss && html.includes('class="katex') ? options.mathCss : "",
    formatCss(format),
    PRINT_CSS,
  ].join("\n");
  return [
    "<!DOCTYPE html>",
    '<html lang="en-GB"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    `<title>${escapeHtml(`${input.cover.title} \u2013 ${input.cover.documentType}`)}</title>`,
    `<style>${css}</style>`,
    "</head><body>",
    format.titlePage ? titlePageHtml(input.cover, input.kind) : "",
    frontMatterHtml(input, format, { headings, tables, figures, references: body.appendReferences }),
    `<main>${chaptered ? "" : `<h1 class="doc-title">${escapeHtml(docTitle)}</h1>`}${html}</main>`,
    body.appendReferences ? referencesHtml(list) : "",
    `<p class="disclosure">${escapeHtml(OUTPUT_COPY.disclosure)}</p>`,
    "</body></html>",
  ].join("");
}

/** Footer on every page ("Page 2 of 9"); Chromium fills the page number spans. Header/footer use their own fonts. */
export function footerTemplate(): string {
  return `<div style="width:100%;font-size:9px;font-family:'Times New Roman',serif;color:#444;text-align:center;">${escapeHtml(
    EXPORT_COPY.footerPage,
  )} <span class="pageNumber"></span> ${escapeHtml(EXPORT_COPY.footerOf)} <span class="totalPages"></span></div>`;
}
