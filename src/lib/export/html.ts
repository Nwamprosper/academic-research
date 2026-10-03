/**
 * Standalone print HTML for a PDF export. The stored draft goes through the same Markdown + KaTeX pipeline
 * as the output page (`prepareMarkdown`, `remarkSlots`, GFM, remark-math, rehype-katex), rendered to a
 * static string: citations become plain author-year text (no links or hover cards), raw HTML in the text
 * is dropped, and every value inserted here is escaped. Pure: fonts and KaTeX styles are passed in.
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
import type { CoverPage } from "./cover";
import { referenceList, type PrintReference } from "./references";

export type PrintInput = {
  cover: CoverPage;
  kind: OutputKind;
  /** Stored display content (`Generation.content`, with cite tokens). */
  markdown: string;
  /** Every reference of the output in the chosen style (cited and not). */
  references: PrintReference[];
  style: CitationStyleId;
};

/** A table of contents is added when the document has more headings than this. */
export const TOC_MIN_HEADINGS = 4;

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

type Heading = { node: Element; level: 1 | 2; text: string; id: string; number: string | null };

type Context = { slots: Slot[]; refs: Map<string, StoredReference>; headings: Heading[] };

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
    if (/^h[1-3]$/.test(child.tagName)) {
      ctx.headings.push({ node: child, level: child.tagName === "h3" ? 2 : 1, text: textOf(child).trim(), id: "", number: null });
    }
    if (child.tagName === "table") {
      // "Table 1: …" written just before a table becomes its caption.
      let prevIndex = out.length - 1;
      while (prevIndex >= 0 && out[prevIndex].type === "text" && !(out[prevIndex] as Text).value.trim()) prevIndex--;
      const prev = out[prevIndex];
      if (prev && prev.type === "element" && prev.tagName === "p" && TABLE_CAPTION_RE.test(textOf(prev))) {
        out.splice(prevIndex, 1);
        child.children.unshift(el("caption", null, prev.children));
      }
    }
    out.push(child);
  }
  parent.children = out as typeof parent.children;
}

const NUMBERED_RE = /^(chapter\s+\d+\b|\d+(\.\d+)*[.)]?\s)/i;
const REFERENCES_RE = /^references$/i;

/** Numbers level-1 and level-2 headings (1, 1.1) unless the draft already numbers them (e.g. "Chapter 3: …"). */
function numberHeadings(headings: Heading[]) {
  const numbered = !headings.some((h) => NUMBERED_RE.test(h.text));
  let major = 0;
  let minor = 0;
  headings.forEach((h, i) => {
    h.id = `sec-${i + 1}`;
    h.node.properties = { ...h.node.properties, id: h.id };
    if (!numbered || REFERENCES_RE.test(h.text)) return;
    if (h.level === 1) {
      major++;
      minor = 0;
      h.number = String(major);
    } else {
      minor++;
      h.number = major ? `${major}.${minor}` : String(minor);
    }
    h.node.children.unshift(el("span", "hnum", [text(h.number)]), text(" "));
  });
}

function renderMarkdown(markdown: string, refs: Map<string, StoredReference>): { html: string; headings: Heading[] } {
  const { text: prepared, slots } = prepareMarkdown(markdown);
  const ctx: Context = { slots, refs, headings: [] };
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
  return { html, headings: ctx.headings };
}

function coverHtml(cover: CoverPage): string {
  const rows = [...cover.fields, { label: EXPORT_COPY.cover.labels.date, value: cover.date, placeholder: false }]
    .map(
      (f) =>
        `<div class="cover-row"><dt>${escapeHtml(f.label)}</dt><dd${f.placeholder ? ' class="placeholder"' : ""}>${escapeHtml(f.value)}</dd></div>`,
    )
    .join("");
  const question = cover.question
    ? `<p class="cover-question"><span>${escapeHtml(EXPORT_COPY.question)}</span> ${escapeHtml(cover.question)}</p>`
    : "";
  return `<section class="cover"><p class="cover-type">${escapeHtml(cover.documentType)}</p><h1 class="cover-title${
    cover.titlePlaceholder ? " placeholder" : ""
  }">${escapeHtml(cover.title)}</h1>${question}<dl class="cover-fields">${rows}</dl></section>`;
}

function tocHtml(headings: Pick<Heading, "level" | "text" | "number">[]): string {
  const items = headings
    .map(
      (h) =>
        `<li class="toc-l${h.level}">${h.number ? `<span class="hnum">${escapeHtml(h.number)}</span> ` : ""}${escapeHtml(h.text)}</li>`,
    )
    .join("");
  return `<nav class="toc"><h2>${escapeHtml(EXPORT_COPY.contents)}</h2><ol>${items}</ol></nav>`;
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

/** Document styles: A4 with 2.5 cm margins (set on the PDF), serif text, bordered tables, hanging references. */
export const PRINT_CSS = `
@page { size: A4; }
html { font-size: 11.5pt; background: #fff; }
body { margin: 0; color: #111; font-family: 'Source Serif 4', 'Times New Roman', Times, serif; line-height: 1.55; font-kerning: normal; }
p, li { orphans: 3; widows: 3; }
p { margin: 0 0 0.7em; text-align: justify; hyphens: auto; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; break-after: avoid; page-break-after: avoid; font-weight: 700; }
h1 { font-size: 1.6em; margin: 0 0 0.8em; }
h2 { font-size: 1.3em; margin: 1.4em 0 0.5em; }
h3 { font-size: 1.12em; margin: 1.2em 0 0.4em; }
h4, h5, h6 { font-size: 1em; margin: 1em 0 0.3em; }
.hnum { font-variant-numeric: tabular-nums; }
.doc-title { font-size: 1.5em; margin-bottom: 1em; }
.cover { min-height: 23.5cm; display: flex; flex-direction: column; justify-content: center; text-align: center; break-after: page; page-break-after: always; }
.cover-type { text-transform: uppercase; letter-spacing: 0.12em; font-size: 0.9em; color: #444; text-align: center; margin-bottom: 1.2em; }
.cover-title { font-size: 2em; margin: 0 auto 1.2em; max-width: 14cm; }
.cover-question { text-align: center; font-style: italic; margin: 0 auto 1.6em; max-width: 13cm; }
.cover-question span { font-style: normal; font-weight: 700; }
.cover-fields { margin: 1.5em auto 0; max-width: 13cm; text-align: left; }
.cover-row { display: flex; gap: 1em; padding: 0.25em 0; border-bottom: 0.5pt solid #ccc; }
.cover-row dt { width: 42%; font-weight: 700; }
.cover-row dd { margin: 0; flex: 1; }
.placeholder { color: #555; font-style: italic; }
.toc { break-after: page; page-break-after: always; }
.toc ol { list-style: none; padding: 0; margin: 0; }
.toc li { padding: 0.2em 0; }
.toc .toc-l2 { padding-left: 1.6em; }
ul, ol { padding-left: 1.6em; margin: 0 0 0.8em; }
li { margin: 0.2em 0; }
blockquote { margin: 0.8em 0; padding-left: 1em; border-left: 2pt solid #999; color: #333; }
code { font-family: Consolas, 'Courier New', monospace; font-size: 0.88em; }
pre { white-space: pre-wrap; background: #f4f4f4; padding: 0.6em; border-radius: 3pt; font-size: 0.88em; }
hr { border: 0; border-top: 0.5pt solid #999; margin: 1.2em 0; }
table { border-collapse: collapse; width: 100%; margin: 0.8em 0 1.1em; font-size: 0.92em; line-height: 1.4; }
caption { caption-side: top; text-align: left; font-weight: 700; padding: 0 0 0.35em; }
th, td { border: 0.75pt solid #444; padding: 0.3em 0.5em; vertical-align: top; text-align: left; }
th { background: #eee; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
.katex { font-size: 1.08em; }
.katex-display { margin: 0.9em 0; break-inside: avoid; }
.source-label { font-style: italic; color: #333; }
.references h2 { margin-top: 1.8em; }
.references ul { list-style: none; padding: 0; }
.references li { padding-left: 2em; text-indent: -2em; margin: 0 0 0.5em; text-align: left; overflow-wrap: anywhere; }
.disclosure { margin-top: 2.2em; padding-top: 0.5em; border-top: 0.5pt solid #999; font-size: 0.88em; color: #333; text-align: left; }
`;

const CSP = "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:";

/**
 * `fontCss` is always embedded; `mathCss` (KaTeX styles and fonts, the largest part) only when the
 * rendered document contains maths, which keeps most exports small for the browser to parse.
 */
export function buildPrintHtml(input: PrintInput, options: { assetCss?: string; mathCss?: string } = {}): string {
  const refMap = new Map(
    input.references.map((r): [string, StoredReference] => [
      r.key,
      { paperId: r.key, inText: r.inText, text: "", title: "", doi: null, url: null, basis: r.basis, cited: r.cited },
    ]),
  );
  const list = referenceList(input.references);
  const body = bodyMarkdown(input.kind, input.markdown, list.length > 0);
  const { html, headings } = renderMarkdown(body.markdown, refMap);
  const tocEntries = body.appendReferences
    ? [...headings, { level: 1 as const, text: EXPORT_COPY.references, number: null }]
    : headings;
  const toc = tocEntries.length > TOC_MIN_HEADINGS ? tocHtml(tocEntries) : "";
  const docTitle = input.kind === "qa" && input.cover.question ? input.cover.question : input.cover.documentType;
  return [
    "<!DOCTYPE html>",
    '<html lang="en-GB"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    `<title>${escapeHtml(`${input.cover.title} \u2013 ${input.cover.documentType}`)}</title>`,
    `<style>${options.assetCss ?? ""}\n${options.mathCss && html.includes('class="katex') ? `${options.mathCss}\n` : ""}${PRINT_CSS}</style>`,
    "</head><body>",
    coverHtml(input.cover),
    toc,
    `<main><h1 class="doc-title">${escapeHtml(docTitle)}</h1>${html}</main>`,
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
