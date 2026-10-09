import type { PhrasingContent, Root, Text } from "mdast";
import { visit } from "unist-util-visit";
import { RAW_MARKER_RE } from "./plain";

/**
 * Cite tokens hold `|` (which splits GFM table cells) and raw markers look like link references,
 * so both are swapped for private-use placeholders before Markdown parsing and restored as
 * `<cite-slot>` elements afterwards.
 */
export type Slot = { kind: "cite" | "raw" | "paper" | "figure"; body: string };

const OPEN = "\uE000";
const CLOSE = "\uE001";
const SLOT_RE = /\uE000(\d+)\uE001/g;
const TOKEN_RE = new RegExp(
  [String.raw`\[\[cite:([^\]]*)\]\]`, String.raw`\[\[paper:([^\]]+)\]\]`, String.raw`\[\[figure:([A-Za-z0-9_-]{1,40})\]\]`, RAW_MARKER_RE.source].join("|"),
  "g",
);

/**
 * `\[...\]` and `\(...\)` become dollar delimiters (remark-math only reads dollars; `\\[4pt]` row
 * spacing is left alone), and a `$$...$$` alone on its line becomes a display block, which
 * remark-math would otherwise render inline.
 */
export function normaliseMathDelimiters(text: string): string {
  return text
    .replace(/(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]/g, (_, body: string) => `\n$$\n${body.trim()}\n$$\n`)
    .replace(/(?<!\\)\\\(([\s\S]+?)(?<!\\)\\\)/g, (_, body: string) => `$${body.trim()}$`)
    .replace(/^[ \t]*\$\$(?!\s*$)([^\n]+?)\$\$[ \t]*$/gm, (_, body: string) => `\n$$\n${body.trim()}\n$$\n`);
}

/**
 * Streaming text: drops an unfinished `$...` or `$$...` at the end so half an equation is never
 * rendered as broken math or raw LaTeX; it appears once its closing delimiter arrives.
 */
export function completeMathPrefix(text: string): string {
  let display = -1;
  let inline = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "$") {
      if (text[i + 1] === "$") {
        if (inline < 0) display = display < 0 ? i : -1;
        i++;
      } else if (display < 0) {
        inline = inline < 0 ? i : -1;
      }
      continue;
    }
    if (c === "\n" && text[i + 1] === "\n" && inline >= 0) inline = -1;
  }
  const cut = display >= 0 ? display : inline;
  return cut >= 0 ? text.slice(0, cut) : text;
}

export function prepareMarkdown(markdown: string, live = false): { text: string; slots: Slot[] } {
  let text = normaliseMathDelimiters(markdown.replace(/\r\n/g, "\n"));
  if (live) text = completeMathPrefix(text);
  const slots: Slot[] = [];
  text = text.replace(TOKEN_RE, (raw, cite: string | undefined, paper: string | undefined, figure: string | undefined) => {
    slots.push(
      cite !== undefined
        ? { kind: "cite", body: cite }
        : paper !== undefined
          ? { kind: "paper", body: paper }
          : figure !== undefined
            ? { kind: "figure", body: figure }
            : { kind: "raw", body: raw },
    );
    return `${OPEN}${slots.length - 1}${CLOSE}`;
  });
  return { text, slots };
}

type SlotNode = { type: "citeSlot"; data: { hName: "cite-slot"; hProperties: { dataSlot: string } } };

/** Remark plugin: turns placeholders in text into `<cite-slot data-slot="n">` elements. */
export function remarkSlots() {
  return (tree: Root) => {
    visit(tree, "text", (node: Text, index, parent) => {
      if (!parent || index === undefined || !node.value.includes(OPEN)) return;
      const parts: (Text | SlotNode)[] = [];
      let last = 0;
      for (const match of node.value.matchAll(SLOT_RE)) {
        if (match.index > last) parts.push({ type: "text", value: node.value.slice(last, match.index) });
        parts.push({ type: "citeSlot", data: { hName: "cite-slot", hProperties: { dataSlot: match[1] } } });
        last = match.index + match[0].length;
      }
      if (last < node.value.length) parts.push({ type: "text", value: node.value.slice(last) });
      (parent.children as PhrasingContent[]).splice(index, 1, ...(parts as PhrasingContent[]));
      return index + parts.length;
    });
  };
}