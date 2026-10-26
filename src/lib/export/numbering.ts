/**
 * Heading numbers, shared by the PDF export and the on-screen document so both number alike. A chaptered
 * document ("## Chapter 3: …") gets chapter openers in the template's chapter style and sections numbered
 * by chapter (3.1, 3.1.1); other documents get 1, 1.1, 1.1.1. The section style limits the depth ("1.1":
 * two levels, "none": no numbers). Headings the writer already numbered keep their own numbers, and an
 * unchaptered document where any heading is numbered is left as written. Pure (hast) and client-safe.
 */
import type { Element, ElementContent, Root, RootContent } from "hast";
import type { ChapterStyle, SectionStyle } from "@/lib/templates/schema";
import { chapterOpener } from "./format";

export type Heading = { node: Element; level: 1 | 2 | 3; text: string; id: string; number: string | null };

export type NumberingOptions = {
  chapterStyle: ChapterStyle;
  sectionStyle: SectionStyle;
  /** Print: replace chapter headings with opener spans and give every heading an id for the contents. */
  decorate: boolean;
  /** "1." rather than "1" before a top-level section of an unchaptered document. */
  topLevelPeriod?: boolean;
};

const HEADING_LEVEL: Record<string, Heading["level"]> = { h1: 1, h2: 1, h3: 2, h4: 3 };

export const NUMBERED_RE = /^(chapter\s+\S+\b|\d+(\.\d+)*[.)]?\s)/i;
const OWN_NUMBER_RE = /^(\d+(?:\.\d+)*)[.)]?\s/;
export const REFERENCE_TITLE_RE = /^(references|bibliography|works\s+cited|reference\s+list)$/i;

export function textOf(node: RootContent | ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map(textOf).join("");
  return "";
}

const span = (className: string, value: string): Element => ({ type: "element", tagName: "span", properties: { className: [className] }, children: [{ type: "text", value }] });

/** h1–h4 headings in document order (h5/h6 are never numbered). */
export function collectHeadings(tree: Root | Element): Heading[] {
  const out: Heading[] = [];
  const walk = (parent: Root | Element) => {
    for (const child of parent.children) {
      if (child.type !== "element") continue;
      const level = HEADING_LEVEL[child.tagName];
      if (level) out.push({ node: child, level, text: textOf(child).trim(), id: "", number: null });
      else walk(child);
    }
  };
  walk(tree);
  return out;
}

function addNumber(h: Heading, number: string) {
  h.number = number;
  h.node.children.unshift(span("hnum", number), { type: "text", value: " " });
}

const depthOf = (style: SectionStyle) => (style === "none" ? 0 : style === "1.1" ? 2 : 3);

/** Numbers headings in place. Returns whether the document is chaptered. */
export function numberHeadings(headings: Heading[], options: NumberingOptions): boolean {
  if (options.decorate) {
    headings.forEach((h, i) => {
      h.id = `sec-${i + 1}`;
      h.node.properties = { ...h.node.properties, id: h.id };
    });
  }
  const depth = depthOf(options.sectionStyle);
  const chaptered = headings.some((h) => h.level === 1 && chapterOpener(h.text));
  if (chaptered) {
    let chapter = 0;
    let section = 0;
    let sub = 0;
    for (const h of headings) {
      if (h.level === 1) {
        const opener = chapterOpener(h.text, options.chapterStyle);
        chapter = opener?.number ?? 0;
        section = sub = 0;
        if (!options.decorate) continue;
        if (opener) {
          const inline = options.chapterStyle === "1";
          h.node.properties = { ...h.node.properties, className: inline ? ["chapter", "chapter-inline"] : ["chapter"] };
          h.node.children = [span("chapter-no", opener.label), ...(opener.title ? [span("chapter-title", opener.title)] : [])];
          h.text = opener.title ? `${opener.label}: ${opener.title}` : opener.label;
        } else if (REFERENCE_TITLE_RE.test(h.text)) {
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
      if (own || h.level > depth) continue;
      addNumber(h, h.level === 2 ? `${chapter}.${section}` : `${chapter}.${section || 1}.${sub}`);
    }
    return true;
  }
  if (!depth || headings.some((h) => NUMBERED_RE.test(h.text))) return false;
  let major = 0;
  let minor = 0;
  let sub = 0;
  for (const h of headings) {
    if (REFERENCE_TITLE_RE.test(h.text)) continue;
    if (h.level === 1) {
      major++;
      minor = sub = 0;
      addNumber(h, options.topLevelPeriod ? `${major}.` : String(major));
    } else if (h.level === 2) {
      minor++;
      sub = 0;
      if (depth >= 2) addNumber(h, major ? `${major}.${minor}` : String(minor));
    } else {
      sub++;
      if (depth >= 3) addNumber(h, [major, minor, sub].filter(Boolean).join("."));
    }
  }
  return false;
}

function romanLower(n: number): string {
  const table: [number, string][] = [[10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let rest = n;
  let out = "";
  for (const [value, numeral] of table) {
    while (rest >= value) {
      out += numeral;
      rest -= value;
    }
  }
  return out;
}

/**
 * The level below "1.1.1" (an h5 in the text) numbered (i), (ii), (iii) under its sub-section; the count starts
 * again under every heading of a higher level. Returns the number of headings numbered.
 */
export function numberRomanLevel(tree: Root | Element): number {
  let count = 0;
  let n = 0;
  const walk = (parent: Root | Element) => {
    for (const child of parent.children) {
      if (child.type !== "element") continue;
      if (child.tagName === "h5") {
        n++;
        count++;
        child.children.unshift(span("hnum", `(${romanLower(n)})`), { type: "text", value: " " });
      } else if (/^h[1-4]$/.test(child.tagName)) {
        n = 0;
      } else walk(child);
    }
  };
  walk(tree);
  return count;
}

/** Rehype plugin for the on-screen document: the same section numbers as the PDF (chapter openers are drawn by the page). */
export function rehypeHeadingNumbers(options: { chapterStyle: ChapterStyle; sectionStyle: SectionStyle }) {
  return (tree: Root) => {
    numberHeadings(collectHeadings(tree), { ...options, decorate: false });
  };
}
