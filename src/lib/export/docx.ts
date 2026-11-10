/**
 * Word (.docx) export from the same resolved layout as the PDF (`html.ts` shares the body tree, the title
 * page lines and the reference list): page size and margins, body font and size, line spacing,
 * justification, first-line indent, heading styles, chapter openers and section numbers, the title page and
 * the template's preliminary pages, a Word contents field, then the body in its own section so page numbers
 * run lower-roman before Chapter One and restart at 1 in Arabic. Maths keeps its LaTeX source. Pure.
 */
import type { Element, ElementContent, Root, RootContent } from "hast";
import {
  AlignmentType,
  BorderStyle,
  Document,
  FileChild,
  Footer,
  Header,
  ImageRun,
  LevelFormat,
  NumberFormat,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
  type IParagraphOptions,
  type IParagraphStyleOptions,
  type ISectionOptions,
} from "docx";
import { APP_NAME, OUTPUT_COPY } from "@/lib/copy";
import { EXPORT_COPY } from "@/lib/copy/export";
import { PAGE_SIZE_CM, pageMarginsCm, type DocumentLayout } from "@/lib/templates/layout";
import type { FrontItem, HeadingStyle } from "@/lib/templates/schema";
import { abbreviationsOf } from "@/lib/it-report/abbreviations";
import { fillText } from "./tokens";
import { buildBodyTree, DEFAULT_TITLES, LONG_KINDS, preparePrint, titleBlockLines, type Line, type PrintFigure, type PrintInput } from "./html";
import type { PrintReference } from "./references";

const F = EXPORT_COPY.formal;
const twip = (cm: number) => Math.round((cm * 1440) / 2.54);
const pt20 = (pt: number) => Math.round(pt * 20);
const lineOf = (spacing: number) => Math.round(240 * spacing);
const MONO = "Consolas";
const MATH = "Cambria Math";
const PLACEHOLDER_COLOUR = "444444";

const HEADING_IDS = ["Heading1", "Heading2", "Heading3", "Heading4", "Heading5"] as const;
type HeadingId = (typeof HEADING_IDS)[number];

type Fmt = { bold?: boolean; italics?: boolean; code?: boolean; math?: boolean; superScript?: boolean; subScript?: boolean; strike?: boolean; size?: number; colour?: string; caps?: "title" };
type TocItem = { title: string; level: number };

const classes = (node: Element): string[] => (Array.isArray(node.properties?.className) ? node.properties.className.map(String) : []);
const titleCase = (value: string) => value.replace(/(^|[\s(\-–—"'])(\p{L})/gu, (_m, lead: string, c: string) => lead + c.toUpperCase());

function run(text: string, fmt: Fmt): TextRun {
  return new TextRun({
    text: fmt.caps === "title" ? titleCase(text) : text,
    bold: fmt.bold,
    italics: fmt.italics,
    superScript: fmt.superScript,
    subScript: fmt.subScript,
    strike: fmt.strike,
    size: fmt.size,
    color: fmt.colour,
    ...(fmt.code ? { font: MONO } : fmt.math ? { font: MATH } : {}),
  });
}

function plainText(node: RootContent | ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map(plainText).join("");
  return "";
}

/** Inline content as runs. Soft line breaks inside a paragraph become spaces, as in print. */
function inlines(nodes: ElementContent[], fmt: Fmt = {}): TextRun[] {
  const out: TextRun[] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      const value = node.value.replace(/\s*\n\s*/g, " ");
      if (value) out.push(run(value, fmt));
      continue;
    }
    if (node.type !== "element") continue;
    const cls = classes(node);
    switch (node.tagName) {
      case "br":
        out.push(new TextRun({ break: 1 }));
        break;
      case "strong":
      case "b":
        out.push(...inlines(node.children, { ...fmt, bold: true }));
        break;
      case "em":
      case "i":
        out.push(...inlines(node.children, { ...fmt, italics: true }));
        break;
      case "del":
      case "s":
        out.push(...inlines(node.children, { ...fmt, strike: true }));
        break;
      case "sup":
        out.push(...inlines(node.children, { ...fmt, superScript: true }));
        break;
      case "sub":
        out.push(...inlines(node.children, { ...fmt, subScript: true }));
        break;
      case "code":
        out.push(run(plainText(node), cls.includes("math-inline") ? { ...fmt, math: true } : { ...fmt, code: true }));
        break;
      case "span":
        out.push(...inlines(node.children, cls.includes("source-label") ? { ...fmt, italics: true } : fmt));
        break;
      default:
        out.push(...inlines(node.children, fmt));
    }
  }
  return out;
}

/* ---------------------------------------------------------------- styles */

function headingStyle(id: HeadingId, name: string, h: HeadingStyle, font: string, outlineLevel: number): IParagraphStyleOptions {
  return {
    id,
    name,
    basedOn: "Normal",
    next: "Normal",
    quickFormat: true,
    run: { font, size: h.size_pt * 2, bold: h.bold, italics: h.italic, allCaps: h.case === "upper", color: "000000" },
    paragraph: {
      alignment: h.alignment === "center" ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { before: pt20(h.space_before_pt), after: pt20(h.space_after_pt) },
      indent: { firstLine: 0 },
      keepNext: true,
      keepLines: true,
      outlineLevel,
    },
  };
}

function styles(layout: DocumentLayout) {
  const f = layout.formatting;
  const font = f.typography.body_font;
  const h = f.typography.headings;
  const justified = f.typography.alignment === "justified" ? AlignmentType.JUSTIFIED : AlignmentType.LEFT;
  const body = f.typography.body_size_pt;
  return {
    default: {
      document: {
        run: { font, size: body * 2, language: { value: f.language } },
        paragraph: { spacing: { line: lineOf(f.spacing.line_spacing), after: pt20(f.spacing.paragraph_after_pt) } },
      },
    },
    paragraphStyles: [
      headingStyle("Heading1", "Heading 1", h.chapter_title, font, 0),
      headingStyle("Heading2", "Heading 2", h.h1, font, 1),
      headingStyle("Heading3", "Heading 3", h.h2, font, 2),
      headingStyle("Heading4", "Heading 4", h.h3, font, 3),
      headingStyle("Heading5", "Heading 5", h.h4, font, 4),
      {
        id: "BodyText",
        name: "Body Text",
        basedOn: "Normal",
        quickFormat: true,
        paragraph: { alignment: justified, indent: { firstLine: twip(f.typography.first_line_indent_cm) } },
      },
      { id: "Plain", name: "Plain Text Block", basedOn: "Normal", paragraph: { alignment: justified } },
      {
        id: "Quote",
        name: "Quote",
        basedOn: "Normal",
        paragraph: { alignment: justified, indent: { left: 720, right: 720 }, spacing: { line: lineOf(f.spacing.block_quote_line_spacing) } },
      },
      {
        id: "Caption",
        name: "caption",
        basedOn: "Normal",
        next: "Normal",
        run: { size: f.tables_and_figures.caption_font_size_pt * 2, color: "000000" },
        paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 60, after: 120 }, keepNext: false },
      },
      { id: "TableText", name: "Table Text", basedOn: "Normal", paragraph: { spacing: { line: 264, after: 0 }, alignment: AlignmentType.LEFT } },
      {
        id: "Reference",
        name: "Reference",
        basedOn: "Normal",
        paragraph: {
          alignment: AlignmentType.JUSTIFIED,
          spacing: { line: lineOf(f.spacing.reference_line_spacing), after: 120 },
          indent: f.citation.hanging_indent ? { left: twip(f.citation.hanging_indent_cm ?? 1.27), hanging: twip(f.citation.hanging_indent_cm ?? 1.27) } : { left: 0 },
        },
      },
      { id: "TitlePage", name: "Title Page", basedOn: "Normal", run: { bold: true, allCaps: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: { line: 360, after: 0 } } },
      {
        id: "Disclosure",
        name: "Disclosure",
        basedOn: "Normal",
        run: { size: Math.round(body * 0.85 * 2) },
        paragraph: { spacing: { before: 480, line: 276 }, border: { top: { style: BorderStyle.SINGLE, size: 4, color: "777777", space: 6 } } },
      },
    ] satisfies IParagraphStyleOptions[],
  };
}

const NUMBERING = {
  config: [
    {
      reference: "bullets",
      levels: ["\u2022", "\u25e6", "\u25aa"].map((text, level) => ({
        level,
        format: LevelFormat.BULLET,
        text,
        alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
      })),
    },
    {
      reference: "numbered",
      levels: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN].map((format, level) => ({
        level,
        format,
        text: `%${level + 1}.`,
        alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
      })),
    },
  ],
};

/* ---------------------------------------------------------------- body */

type Ctx = {
  layout: DocumentLayout;
  toc: TocItem[];
  /** Next list instance, so each numbered list starts again at 1. */
  listInstance: number;
  /** No page break before the first heading of a section (the section already starts a page). */
  sectionStart: boolean;
  figures: Map<string, PrintFigure>;
};

const PX_PER_CM = 96 / 2.54;
const MAX_FIGURE_HEIGHT_CM = 18;

/** An uploaded figure scaled to the text width (and at most 18 cm tall), or the placeholder line. */
function figureBlock(node: Element, ctx: Ctx): Paragraph {
  const figure = ctx.figures.get(String(node.properties?.dataFigure ?? ""));
  if (!figure?.image) return placeholder(F.figurePlaceholder);
  const f = ctx.layout.formatting;
  const margins = pageMarginsCm(f);
  const maxWidth = (PAGE_SIZE_CM[f.page.size].width - margins.left - margins.right) * PX_PER_CM;
  const maxHeight = MAX_FIGURE_HEIGHT_CM * PX_PER_CM;
  const { width, height, mediaType, data, fallback } = figure.image;
  if (mediaType === "image/svg+xml" && !fallback) return placeholder(F.figurePlaceholder);
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  const common = {
    transformation: { width: Math.round(width * scale), height: Math.round(height * scale) },
    altText: { name: figure.id, title: figure.caption, description: figure.caption },
  };
  ctx.sectionStart = false;
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    keepNext: f.tables_and_figures.figure_caption_position !== "above",
    spacing: { before: 240, after: 80 },
    children: [
      mediaType === "image/svg+xml"
        ? new ImageRun({ type: "svg", data, fallback: { type: "png", data: fallback! }, ...common })
        : new ImageRun({ type: mediaType === "image/png" ? "png" : "jpg", data, ...common }),
    ],
  });
}

function heading(ctx: Ctx, id: HeadingId, children: TextRun[], title: string, pageBreak: boolean): Paragraph {
  const level = HEADING_IDS.indexOf(id) + 1;
  if (level <= 3 && title) ctx.toc.push({ title, level });
  const paragraph = new Paragraph({ style: id, children, pageBreakBefore: pageBreak && !ctx.sectionStart });
  ctx.sectionStart = false;
  return paragraph;
}

function bodyParagraph(ctx: Ctx, options: IParagraphOptions): Paragraph {
  ctx.sectionStart = false;
  return new Paragraph(options);
}

function chapterHeading(node: Element, ctx: Ctx): Paragraph {
  const parts = node.children.filter((c): c is Element => c.type === "element" && c.tagName === "span");
  const number = parts.find((p) => classes(p).includes("chapter-no"));
  const title = parts.find((p) => classes(p).includes("chapter-title"));
  const breakBefore = ctx.layout.formatting.typography.headings.chapter_title.page_break_before;
  if (!number) return heading(ctx, "Heading1", inlines(node.children), plainText(node).trim(), breakBefore);
  const inline = classes(node).includes("chapter-inline");
  const numberText = plainText(number);
  const titleText = title ? plainText(title) : "";
  const children = [new TextRun(numberText)];
  if (titleText) children.push(inline ? new TextRun(` ${titleText}`) : new TextRun({ text: titleText, break: 1 }));
  return heading(ctx, "Heading1", children, titleText ? `${numberText}: ${titleText}` : numberText, breakBefore);
}

const HEADING_FOR_TAG: Record<string, HeadingId> = { h1: "Heading2", h2: "Heading2", h3: "Heading3", h4: "Heading4", h5: "Heading5", h6: "Heading5" };

function listItems(list: Element, ctx: Ctx, level: number, out: FileChild[]) {
  const ordered = list.tagName === "ol";
  const instance = ordered ? ctx.listInstance++ : 0;
  for (const item of list.children) {
    if (item.type !== "element" || item.tagName !== "li") continue;
    const inline: ElementContent[] = [];
    const rest: Element[] = [];
    for (const child of item.children) {
      if (child.type === "element" && (child.tagName === "ul" || child.tagName === "ol" || child.tagName === "p" || child.tagName === "pre" || child.tagName === "blockquote")) rest.push(child);
      else inline.push(child);
    }
    let numbered = false;
    const numbering = { reference: ordered ? "numbered" : "bullets", level: Math.min(level, 2), ...(ordered ? { instance } : {}) };
    const runs = inlines(inline);
    if (runs.length && plainText({ type: "element", tagName: "span", properties: {}, children: inline }).trim()) {
      out.push(bodyParagraph(ctx, { style: "Plain", numbering, children: runs }));
      numbered = true;
    }
    for (const child of rest) {
      if (child.tagName === "ul" || child.tagName === "ol") listItems(child, ctx, level + 1, out);
      else if (child.tagName === "p" && !numbered) {
        out.push(bodyParagraph(ctx, { style: "Plain", numbering, children: inlines(child.children) }));
        numbered = true;
      } else if (child.tagName === "p") out.push(bodyParagraph(ctx, { style: "Plain", indent: { left: 720 * (level + 1) }, children: inlines(child.children) }));
      else out.push(...blocks(child.children as RootContent[], ctx, "Quote"));
    }
  }
}

function table(node: Element, ctx: Ctx): FileChild[] {
  const tf = ctx.layout.formatting.tables_and_figures;
  const rows: { cells: Element[]; header: boolean }[] = [];
  let caption: Element | null = null;
  const collect = (parent: Element, header: boolean) => {
    for (const child of parent.children) {
      if (child.type !== "element") continue;
      if (child.tagName === "caption") caption = child;
      else if (child.tagName === "thead") collect(child, true);
      else if (child.tagName === "tbody" || child.tagName === "tfoot") collect(child, false);
      else if (child.tagName === "tr") rows.push({ cells: child.children.filter((c): c is Element => c.type === "element" && (c.tagName === "td" || c.tagName === "th")), header });
    }
  };
  collect(node, false);
  if (!rows.length) return [];
  const width = Math.max(...rows.map((r) => r.cells.length));
  // Three horizontal rules only (above and below the column headings, and at the foot), when the template asks.
  const three = tf.table_style === "three-line";
  const rule = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
  const off = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  let lastHeader = -1;
  rows.forEach((r, i) => {
    if (r.header) lastHeader = i;
  });
  const built = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    ...(three ? { borders: { top: off, bottom: off, left: off, right: off, insideHorizontal: off, insideVertical: off } } : {}),
    rows: rows.map(
      (r, rowIndex) =>
        new TableRow({
          tableHeader: r.header,
          cantSplit: true,
          children: Array.from({ length: width }, (_, i) => {
            const cell = r.cells[i];
            const bold = r.header || cell?.tagName === "th";
            return new TableCell({
              ...(three
                ? { borders: { top: rowIndex === 0 ? rule : off, bottom: rowIndex === lastHeader || rowIndex === rows.length - 1 ? rule : off, left: off, right: off } }
                : {}),
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [new Paragraph({ style: "TableText", children: cell ? inlines(cell.children, { bold }) : [] })],
            });
          }),
        }),
    ),
  });
  ctx.sectionStart = false;
  if (!caption) return [built, new Paragraph({ style: "TableText", children: [] })];
  const above = tf.table_caption_position !== "below";
  const label = new Paragraph({
    style: "Caption",
    keepNext: above,
    ...(tf.table_caption_align === "left" ? { alignment: AlignmentType.LEFT } : {}),
    ...(tf.table_on_own_page && above ? { pageBreakBefore: true } : {}),
    children: inlines((caption as Element).children, { bold: true }),
  });
  return above ? [label, built, new Paragraph({ style: "TableText", children: [] })] : [built, label];
}

function blocks(nodes: RootContent[], ctx: Ctx, paragraphStyle: "BodyText" | "Quote" = "BodyText"): FileChild[] {
  const out: FileChild[] = [];
  const h = ctx.layout.formatting.typography.headings;
  for (const node of nodes) {
    if (node.type !== "element") continue;
    const cls = classes(node);
    switch (node.tagName) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        if (cls.includes("chapter")) {
          out.push(chapterHeading(node, ctx));
          break;
        }
        const id = HEADING_FOR_TAG[node.tagName];
        out.push(heading(ctx, id, inlines(node.children), plainText(node).trim(), id === "Heading2" && h.h1.page_break_before));
        break;
      }
      case "p":
        if (cls.includes("figure-caption")) out.push(bodyParagraph(ctx, { style: "Caption", children: inlines(node.children) }));
        else out.push(bodyParagraph(ctx, { style: paragraphStyle, children: inlines(node.children) }));
        break;
      case "ul":
      case "ol":
        listItems(node, ctx, 0, out);
        break;
      case "blockquote":
        out.push(...blocks(node.children as RootContent[], ctx, "Quote"));
        break;
      case "table":
        out.push(...table(node, ctx));
        break;
      case "pre": {
        const code = node.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
        const source = plainText(code ?? node).replace(/\n$/, "");
        if (code && classes(code).includes("math-display")) {
          out.push(bodyParagraph(ctx, { alignment: AlignmentType.CENTER, keepLines: true, children: [run(source, { math: true })] }));
        } else {
          const lines = source.split("\n");
          out.push(
            bodyParagraph(ctx, {
              spacing: { line: 240, after: 120 },
              children: lines.map((l, i) => new TextRun({ text: l, font: MONO, size: 20, ...(i ? { break: 1 } : {}) })),
            }),
          );
        }
        break;
      }
      case "hr":
        out.push(bodyParagraph(ctx, { children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "777777", space: 1 } } }));
        break;
      case "div":
        if (cls.includes("figure-image")) out.push(figureBlock(node, ctx));
        else out.push(...blocks(node.children as RootContent[], ctx, paragraphStyle));
        break;
      default:
        out.push(...blocks(node.children as RootContent[], ctx, paragraphStyle));
    }
  }
  return out;
}

function referenceParagraphs(list: PrintReference[]): Paragraph[] {
  return list.map((r) => {
    const children = [new TextRun(r.parts.lead)];
    if (r.parts.venue) children.push(new TextRun(" "), new TextRun({ text: r.parts.venue, italics: true }), new TextRun(r.parts.venueEnd ?? "."));
    if (r.parts.tail) children.push(new TextRun(r.parts.tail));
    return new Paragraph({ style: "Reference", children });
  });
}

/* ---------------------------------------------------------------- title page and preliminary pages */

function lineRuns(line: Line, fmt: Fmt = {}): TextRun[] {
  return line.map((s) => run(s.text, s.placeholder ? { ...fmt, italics: false, colour: PLACEHOLDER_COLOUR } : fmt));
}

function titlePage(input: PrintInput, layout: DocumentLayout): Paragraph[] {
  const out: Paragraph[] = [];
  const short = !LONG_KINDS.has(input.kind);
  for (const block of layout.formatting.title_page.blocks) {
    const lines = titleBlockLines(block, input.cover, input.kind);
    const fmt: Fmt = { ...(block.bold === false ? { bold: false } : {}), ...(block.size_pt ? { size: block.size_pt * 2 } : {}), ...(block.case === "title" ? { caps: "title" as const } : {}) };
    const caps = block.case && block.case !== "upper" ? { allCaps: false } : {};
    const after = block.spacing_after_pt ?? 0;
    lines.forEach((line, i) => {
      out.push(
        new Paragraph({
          style: "TitlePage",
          run: caps,
          spacing: { after: i === lines.length - 1 ? pt20(after >= 24 ? Math.max(after, 48) : after) : 0 },
          children: lineRuns(line, fmt),
        }),
      );
    });
    if (block.field === "title" && short) {
      out.push(new Paragraph({ style: "TitlePage", children: [new TextRun(input.cover.documentType)] }));
      if (input.cover.question) out.push(new Paragraph({ style: "TitlePage", spacing: { before: 960 }, children: [new TextRun(input.cover.question)] }));
    }
  }
  return out;
}

const placeholder = (text: string) => new Paragraph({ style: "Plain", children: [new TextRun({ text, italics: true, color: PLACEHOLDER_COLOUR })] });

function plainParagraphs(value: string, style = "Plain", alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]): Paragraph[] {
  return value
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => new Paragraph({ style, alignment, children: p.split("\n").map((l, i) => new TextRun({ text: l, ...(i ? { break: 1 } : {}) })) }));
}

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
};

type SignRole = NonNullable<FrontItem["sign_off"]>[number];

/** Signature rows of a page: the item's own list, else the page's usual one. */
function signRows(item: FrontItem, d: PrintInput["cover"]["details"], fallback: SignRole[]): { name: string; role: string }[] {
  return (item.sign_off ?? fallback).map((role) => ({
    name: role === "student" ? d.student_name.value : role === "supervisor" ? d.supervisor.value : F.namePlaceholder,
    role: F.roles[role],
  }));
}

/** Signature lines: name and role on the left, "Signature and date" on the right. */
function signOff(rows: { name: string; role: string }[]): FileChild[] {
  const signLine = () => new Paragraph({ style: "TableText", spacing: { before: 480, after: 60 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "000000", space: 1 } }, children: [] });
  const text = (value: string, italics = false) => new Paragraph({ style: "TableText", children: [new TextRun({ text: value, italics })] });
  const cell = (children: Paragraph[]) => new TableCell({ width: { size: 45, type: WidthType.PERCENTAGE }, borders: NO_BORDERS, children });
  const gap = () => new TableCell({ width: { size: 10, type: WidthType.PERCENTAGE }, borders: NO_BORDERS, children: [new Paragraph({ children: [] })] });
  return [
    new Paragraph({ children: [], spacing: { after: 240 } }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      rows: rows.map((r) => new TableRow({ cantSplit: true, children: [cell([signLine(), text(r.name), text(r.role, true)]), gap(), cell([signLine(), text(F.signatureDate)])] })),
    }),
  ];
}

function frontMatter(input: PrintInput, layout: DocumentLayout, parts: { tables: string[]; figures: string[]; body: TocItem[]; back: string[] }, ctx: Ctx): FileChild[] {
  const d = input.cover.details;
  const written = input.frontContent ?? {};
  const abbreviations = input.kind === "it-report" ? abbreviationsOf(input.markdown) : [];
  const work = input.kind === "it-report" ? F.work.report : F.work.project;
  const department = d.department.placeholder ? d.department.value : d.department.value.replace(/^department\s+of\s+/i, "");
  const items = layout.front.filter((item) => {
    if (item.type === "list_of_tables") return parts.tables.length > 0;
    if (item.type === "list_of_figures") return parts.figures.length > 0;
    if (item.type === "list_of_abbreviations" && input.kind === "it-report") return abbreviations.length > 0;
    return item.type !== "cover_page" && item.type !== "title_page";
  });
  const titleOf = (item: FrontItem) => item.title ?? DEFAULT_TITLES[item.type] ?? F.pages.title;
  const out: FileChild[] = [];
  for (const item of items) {
    const title = titleOf(item);
    out.push(heading(ctx, "Heading1", [new TextRun(title)], title, true));
    switch (item.type) {
      case "declaration":
        out.push(new Paragraph({ style: "Plain", children: [new TextRun(item.text ? fillText(item.text, input.cover) : F.declarationText(work, d.student_name.value, d.matric_number.value, department, d.institution.value))] }));
        out.push(...signOff(signRows(item, d, ["student"])));
        break;
      case "certification":
        out.push(new Paragraph({ style: "Plain", children: [new TextRun(item.text ? fillText(item.text, input.cover) : F.certificationText(work, d.student_name.value, d.matric_number.value, department, d.institution.value))] }));
        out.push(...signOff(signRows(item, d, ["supervisor", "hod", "external"])));
        break;
      case "approval_page":
        out.push(new Paragraph({ style: "Plain", children: [new TextRun(item.text ? fillText(item.text, input.cover) : F.approvalText(work, department, d.institution.value))] }));
        out.push(...signOff(signRows(item, d, ["supervisor", "hod", "dean"])));
        break;
      case "dedication":
        out.push(...(written.dedication ? plainParagraphs(written.dedication, "Plain", AlignmentType.CENTER) : [placeholder(F.dedicationPlaceholder)]));
        break;
      case "acknowledgement":
        out.push(...(written.acknowledgement ? plainParagraphs(written.acknowledgement) : [placeholder(F.acknowledgementsPlaceholder)]));
        break;
      case "abstract": {
        out.push(...(written.abstract ? plainParagraphs(written.abstract) : [placeholder(F.abstractPlaceholder)]));
        if (item.abstract_keywords !== false && (written.abstract ? written.keywords?.length : true)) {
          const keywords = written.abstract && written.keywords?.length
            ? new TextRun(` ${written.keywords.join(", ")}`)
            : new TextRun({ text: ` ${F.keywordsPlaceholder}`, color: PLACEHOLDER_COLOUR });
          out.push(new Paragraph({ style: "Plain", spacing: { before: 240 }, children: [new TextRun({ text: F.keywords, bold: true }), keywords] }));
        }
        break;
      }
      case "table_of_contents": {
        const front = [...(layout.titlePage ? [F.pages.title] : []), ...items.map(titleOf)].map((t) => ({ title: t, level: 1 }));
        const back = parts.back.map((t) => ({ title: t, level: 1 }));
        out.push(new TableOfContents(title, { hyperlink: true, headingStyleRange: "1-3", cachedEntries: [...front, ...parts.body, ...back] }));
        break;
      }
      case "list_of_tables":
        out.push(...parts.tables.map((t) => new Paragraph({ style: "Plain", children: [new TextRun(t)] })));
        break;
      case "list_of_figures":
        out.push(...parts.figures.map((t) => new Paragraph({ style: "Plain", children: [new TextRun(t)] })));
        break;
      case "list_of_abbreviations":
        out.push(...(abbreviations.length ? abbreviations.map((a) => new Paragraph({ style: "Plain", children: [new TextRun({ text: a.short, bold: true }), new TextRun(`\t${a.full}`)], tabStops: [{ type: TabStopType.LEFT, position: 1800 }] })) : [placeholder(F.abbreviationsPlaceholder)]));
        break;
      case "list_of_appendices":
        out.push(placeholder(F.appendicesPlaceholder));
        break;
      default:
        out.push(placeholder(F.customPlaceholder));
    }
  }
  return out;
}

/* ---------------------------------------------------------------- sections and page numbers */

function pageNumberParagraph(layout: DocumentLayout): Paragraph {
  const right = layout.formatting.numbering.page_number_position.endsWith("right");
  return new Paragraph({
    alignment: right ? AlignmentType.RIGHT : AlignmentType.CENTER,
    spacing: { line: 240, after: 0 },
    children: [new TextRun({ children: [PageNumber.CURRENT] })],
  });
}

function runningText(text: string | null | undefined, size: number): Paragraph[] {
  return text ? [new Paragraph({ spacing: { line: 240, after: 0 }, children: [new TextRun({ text, size: (size - 2) * 2 })] })] : [];
}

/** Header and footer of one section: the page number where the template puts it, and the running texts. */
function headerFooter(layout: DocumentLayout, options: { number: boolean; running: boolean; trace?: string | null }) {
  const f = layout.formatting;
  const top = f.numbering.page_number_position.startsWith("top");
  const size = Math.min(12, Math.max(9, f.typography.body_size_pt));
  const number = options.number ? [pageNumberParagraph(layout)] : [];
  const trace = options.trace
    ? [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { line: 240, before: 0, after: 0 }, children: [new TextRun({ text: options.trace, size: 12, color: "999999" })] })]
    : [];
  const header = [...(options.running ? runningText(f.header_footer.header_text, size) : []), ...(top ? number : [])];
  const footer = [...(options.running ? runningText(f.header_footer.footer_text, size) : []), ...(top ? [] : number), ...trace];
  const empty = () => [new Paragraph({ children: [] })];
  return {
    headers: { default: new Header({ children: header.length ? header : empty() }), first: undefined as Header | undefined },
    footers: { default: new Footer({ children: footer.length ? footer : empty() }), first: undefined as Footer | undefined },
  };
}

function pageProperties(layout: DocumentLayout) {
  const f = layout.formatting;
  const margins = pageMarginsCm(f);
  const size = PAGE_SIZE_CM[f.page.size];
  return {
    size: { width: twip(size.width), height: twip(size.height) },
    margin: {
      top: twip(margins.top),
      right: twip(margins.right),
      bottom: twip(margins.bottom),
      left: twip(margins.left),
      header: twip(margins.top / 2),
      footer: twip(margins.bottom / 2),
    },
  };
}

/** The document as a .docx file. */
export async function buildDocx(input: PrintInput): Promise<Uint8Array> {
  const { layout, refMap, list, body, docTitle, referencesTitle, appendicesTitle } = preparePrint(input);
  const f = layout.formatting;
  const tree = buildBodyTree(body.markdown, refMap, layout, { katex: false, figures: input.figures });
  const ctx: Ctx = { layout, toc: [], listInstance: 1, sectionStart: true, figures: new Map((input.figures ?? []).map((fig) => [fig.id, fig])) };

  const bodyChildren: FileChild[] = [];
  if (!tree.chaptered) bodyChildren.push(heading(ctx, "Heading1", [new TextRun(docTitle)], docTitle, true));
  bodyChildren.push(...blocks((tree.tree as Root).children, ctx));
  const back: string[] = [];
  if (body.appendReferences) {
    bodyChildren.push(heading(ctx, "Heading1", [new TextRun(referencesTitle)], referencesTitle, f.typography.headings.chapter_title.page_break_before));
    bodyChildren.push(...referenceParagraphs(list));
    back.push(referencesTitle);
  }
  if (appendicesTitle) {
    bodyChildren.push(heading(ctx, "Heading1", [new TextRun(appendicesTitle)], appendicesTitle, true));
    bodyChildren.push(placeholder(F.appendixPlaceholder));
    back.push(appendicesTitle);
  }
  bodyChildren.push(new Paragraph({ style: "Disclosure", children: [new TextRun(OUTPUT_COPY.disclosure)] }));
  const bodyToc = ctx.toc.filter((t) => !back.includes(t.title) || t.level > 1);

  const frontCtx: Ctx = { layout, toc: [], listInstance: ctx.listInstance, sectionStart: true, figures: ctx.figures };
  const front: FileChild[] = [];
  if (layout.titlePage) {
    front.push(...titlePage(input, layout));
    frontCtx.sectionStart = false;
  }
  front.push(...frontMatter(input, layout, { tables: tree.tables, figures: tree.figures, body: bodyToc, back }, frontCtx));

  const hasFront = front.length > 0;
  const continuous = !hasFront || !f.numbering.restart_page_numbers_at_chapter_one;
  const page = pageProperties(layout);
  const sections: ISectionOptions[] = [];
  if (hasFront) {
    const hf = headerFooter(layout, { number: continuous || f.numbering.front_matter_pages === "lower-roman", running: continuous });
    const blank = { headers: { first: new Header({ children: [new Paragraph({ children: [] })] }) }, footers: { first: new Footer({ children: [new Paragraph({ children: [] })] }) } };
    sections.push({
      properties: {
        page: { ...page, pageNumbers: { start: 1, formatType: continuous ? NumberFormat.DECIMAL : NumberFormat.LOWER_ROMAN } },
        titlePage: layout.titlePage,
      },
      headers: { default: hf.headers.default, ...(layout.titlePage ? blank.headers : {}) },
      footers: { default: hf.footers.default, ...(layout.titlePage ? blank.footers : {}) },
      children: front,
    });
  }
  const hf = headerFooter(layout, { number: true, running: true, trace: input.trace });
  sections.push({
    properties: { page: { ...page, pageNumbers: continuous && hasFront ? { formatType: NumberFormat.DECIMAL } : { start: 1, formatType: NumberFormat.DECIMAL } } },
    headers: { default: hf.headers.default },
    footers: { default: hf.footers.default },
    children: bodyChildren,
  });

  const doc = new Document({
    creator: APP_NAME,
    title: `${input.cover.title} \u2013 ${input.cover.documentType}`,
    ...(input.trace ? { keywords: input.trace } : {}),
    features: { updateFields: true },
    styles: styles(layout),
    numbering: NUMBERING,
    sections,
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}
