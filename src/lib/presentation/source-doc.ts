/**
 * The uploaded document as ordered, numbered blocks (headings, paragraphs, lists, tables, images). The slide
 * planner reads these blocks and cites them by id, so every slide can be traced to the source. Pure functions
 * only: no file or network access (the byte-level readers live in `uploads/docx-structure.ts`).
 */

export type SourceBlock =
  | { id: string; type: "heading"; level: number; text: string }
  | { id: string; type: "paragraph"; text: string }
  | { id: string; type: "list"; items: string[] }
  | { id: string; type: "table"; header: string[]; rows: string[][]; caption?: string }
  | { id: string; type: "image"; imageId: string; caption?: string; alt?: string };

/** Block content before ids are assigned. */
export type BlockDraft = SourceBlock extends infer B ? (B extends { id: string } ? Omit<B, "id"> : never) : never;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? "";
  });
}

/** Plain text of an HTML fragment: tags removed, entities decoded, whitespace collapsed. */
export function htmlText(html: string): string {
  return decode(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Embedded images of an HTML fragment as [match, src, alt] tuples, whatever the attribute order. */
function imgTags(html: string): [string, string, string | undefined][] {
  return [...html.matchAll(/<img\s[^>]*>/gi)].flatMap((m) => {
    const src = /\ssrc="([^"]*)"/i.exec(m[0])?.[1];
    return src === undefined ? [] : [[m[0], src, /\salt="([^"]*)"/i.exec(m[0])?.[1]] as [string, string, string | undefined]];
  });
}
const CAPTION_RE = /^(?:figure|fig\.?|plate|chart|diagram|image|photo|photograph)\s*\d+/i;
const TABLE_CAPTION_RE = /^table\s*\d+/i;

function tableOf(html: string): { header: string[]; rows: string[][] } | null {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((tr) => [...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => htmlText(cell[1])))
    .filter((cells) => cells.some(Boolean));
  if (rows.length < 2) return null;
  const width = Math.max(...rows.map((r) => r.length));
  const even = rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")]);
  return { header: even[0], rows: even.slice(1) };
}

/**
 * Blocks from the HTML mammoth writes for a .docx. Images must already carry the placeholder `src` "img:<id>".
 * A paragraph that reads like a figure caption is attached to the nearest image (the paragraph stays as text).
 */
export function blocksFromHtml(html: string): BlockDraft[] {
  const out: BlockDraft[] = [];
  const top = /<(h[1-6]|p|ul|ol|table)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  for (const m of html.matchAll(top)) {
    const tag = m[1].toLowerCase();
    const inner = m[2];
    const images = imgTags(inner).filter((i) => i[1].startsWith("img:"));
    const text = htmlText(inner.replace(/<img\b[^>]*>/gi, " "));
    if (tag === "table") {
      const table = tableOf(inner);
      if (table) {
        const before = out[out.length - 1];
        const caption = before?.type === "paragraph" && TABLE_CAPTION_RE.test(before.text) ? before.text : undefined;
        out.push({ type: "table", ...table, ...(caption ? { caption } : {}) });
      }
      for (const img of imgTags(inner)) if (img[1].startsWith("img:")) out.push({ type: "image", imageId: img[1].slice(4), ...(img[2] ? { alt: decode(img[2]) } : {}) });
      continue;
    }
    if (tag === "ul" || tag === "ol") {
      const items = [...inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((li) => htmlText(li[1])).filter(Boolean);
      if (items.length) out.push({ type: "list", items });
      continue;
    }
    if (text) {
      if (tag[0] === "h") out.push({ type: "heading", level: Number(tag[1]), text });
      else out.push({ type: "paragraph", text });
    }
    for (const img of images) {
      const alt = img[2] ? decode(img[2]).trim() : "";
      out.push({ type: "image", imageId: img[1].slice(4), ...(alt ? { alt } : {}) });
    }
    // Caption below an image (the usual place), or the paragraph above it when that one is the caption.
    if (tag === "p" && text && CAPTION_RE.test(text)) {
      for (let i = out.length - 1; i >= 0 && out.length - i <= 3; i--) {
        const b = out[i];
        if (b.type === "image" && !b.caption) {
          b.caption = text;
          break;
        }
      }
    }
  }
  // A caption paragraph that comes before its image (above-the-figure style) is attached to the next image.
  out.forEach((b, i) => {
    if (b.type === "image" && !b.caption) {
      const prev = out[i - 1];
      if (prev?.type === "paragraph" && CAPTION_RE.test(prev.text)) b.caption = prev.text;
    }
  });
  return out;
}

const HEADING_NUMBER_RE = /^(?:chapter\s+\w+[:.]?\s+|\d+(?:\.\d+)*[.)]?\s+|[ivx]+\.\s+)\S/i;

function headingLevel(line: string): number | null {
  const text = line.trim();
  if (!text || text.length > 90 || /[.,;:]$/.test(text) || text.split(/\s+/).length > 12) return null;
  const numbered = /^(\d+(?:\.\d+)*)[.)]?\s+\S/.exec(text);
  if (numbered) return Math.min(3, numbered[1].split(".").length);
  if (HEADING_NUMBER_RE.test(text)) return 1;
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 4 && text === text.toUpperCase()) return 1;
  return null;
}

/**
 * A Word document written without heading styles (numbered or capitalised lines typed as ordinary
 * paragraphs) has no headings as far as Word is concerned. When fewer than two real headings exist, short
 * numbered or all-capital paragraphs that carry no sentence punctuation are read as headings.
 */
export function promoteHeadings(drafts: BlockDraft[]): BlockDraft[] {
  if (drafts.filter((b) => b.type === "heading").length >= 2) return drafts;
  const promoted = drafts.map((b): BlockDraft => {
    if (b.type !== "paragraph") return b;
    const level = headingLevel(b.text);
    return level ? { type: "heading", level, text: b.text } : b;
  });
  // Only worth it when it yields real structure, not one stray all-capital word.
  return promoted.filter((b) => b.type === "heading").length >= 2 ? promoted : drafts;
}

const SPLIT_AT = 900;

/** Splits a very long run of text into paragraph-sized pieces at sentence ends. */
function splitLong(text: string): string[] {
  if (text.length <= SPLIT_AT * 1.6) return [text];
  const sentences = text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [text];
  const parts: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > SPLIT_AT) {
      parts.push(current.trim());
      current = "";
    }
    current += sentence;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/**
 * Blocks from plain text (PDF, or a document without structure): blocks are separated by blank lines, short
 * numbered or capitalised lines become headings, wrapped lines are joined, very long runs are split.
 */
export function blocksFromPlainText(text: string): BlockDraft[] {
  const out: BlockDraft[] = [];
  for (const chunk of text.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const level = headingLevel(lines[0]);
    let rest = lines;
    if (level) {
      out.push({ type: "heading", level, text: lines[0] });
      rest = lines.slice(1);
    }
    if (!rest.length) continue;
    const bullets = rest.filter((l) => /^(?:[-*•–]|\d+[.)])\s+/.test(l));
    if (rest.length > 1 && bullets.length === rest.length) {
      out.push({ type: "list", items: rest.map((l) => l.replace(/^(?:[-*•–]|\d+[.)])\s+/, "")) });
      continue;
    }
    const body = rest.join(" ").replace(/-\s(?=[a-z])/g, "").replace(/\s+/g, " ").trim();
    if (body) for (const piece of splitLong(body)) out.push({ type: "paragraph", text: piece });
  }
  return out;
}

/** Numbers blocks in order ("b1", "b2", …). */
export function numberBlocks(drafts: BlockDraft[]): SourceBlock[] {
  return drafts.map((d, i) => ({ ...d, id: `b${i + 1}` }) as SourceBlock);
}

/** Text of a block as the planner reads it (and as faithfulness checks compare against). */
export function blockText(b: SourceBlock): string {
  switch (b.type) {
    case "heading":
    case "paragraph":
      return b.text;
    case "list":
      return b.items.join(" ");
    case "table":
      return [b.caption ?? "", ...b.header, ...b.rows.flat()].join(" ");
    case "image":
      return [b.caption ?? "", b.alt ?? ""].join(" ").trim();
  }
}

/**
 * The blocks as compact labelled lines for the planner prompt, longest paragraphs shortened evenly when the
 * whole would exceed `maxChars`. Returns whether anything was shortened.
 */
export function serializeBlocks(blocks: SourceBlock[], maxChars: number): { text: string; shortened: boolean } {
  const render = (cap: number) =>
    blocks
      .map((b) => {
        const clip = (s: string) => (s.length > cap ? `${s.slice(0, cap).trimEnd()}…` : s);
        switch (b.type) {
          case "heading": return `[${b.id}] HEADING${b.level}: ${b.text}`;
          case "paragraph": return `[${b.id}] ${clip(b.text)}`;
          case "list": return `[${b.id}] LIST: ${clip(b.items.map((i) => `- ${i}`).join(" "))}`;
          case "table": return `[${b.id}] TABLE${b.caption ? ` (${b.caption})` : ""}: ${[b.header, ...b.rows.slice(0, 12)].map((r) => r.join(" | ")).join(" / ")}${b.rows.length > 12 ? ` … (${b.rows.length} rows in all)` : ""}`;
          case "image": return `[${b.id}] IMAGE ${b.imageId}${b.caption ? `: ${b.caption}` : b.alt ? `: ${b.alt}` : " (no caption)"}`;
        }
      })
      .join("\n");
  let cap = 1500;
  let text = render(cap);
  while (text.length > maxChars && cap > 120) {
    cap = Math.floor(cap * 0.75);
    text = render(cap);
  }
  return { text: text.length > maxChars ? text.slice(0, maxChars) : text, shortened: cap < 1500 };
}

/** True when the blocks have at least two headings (a document with real structure). */
export function hasStructure(blocks: SourceBlock[]): boolean {
  return blocks.filter((b) => b.type === "heading").length >= 2;
}
