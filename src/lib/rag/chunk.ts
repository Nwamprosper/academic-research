import { looksLikeHeading } from "./clean";
import { estimateTokens } from "./tokens";
import type { ChunkDraft, ExtractedPage } from "./types";

export type ChunkOptions = {
  targetTokens?: number;
  maxTokens?: number;
  /** Chunks below this size absorb the next paragraph instead of closing at a section break. */
  minTokens?: number;
  overlapTokens?: number;
};

const DEFAULTS = { targetTokens: 650, maxTokens: 800, minTokens: 500, overlapTokens: 80 };

type Unit = { text: string; page: number; section: string | null; tokens: number; overlap?: boolean };

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9("'\u201c[])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function hardSplit(text: string, maxTokens: number): string[] {
  const maxChars = maxTokens * 4;
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(" ", maxChars);
    if (cut < maxChars / 2) cut = maxChars;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/** Splits an oversized paragraph on sentence boundaries into pieces of about `target` tokens. */
function splitLong(text: string, target: number, max: number): string[] {
  const pieces: string[] = [];
  let current = "";
  for (const sentence of splitSentences(text).flatMap((s) => (estimateTokens(s) > max ? hardSplit(s, max) : [s]))) {
    const next = current ? `${current} ${sentence}` : sentence;
    if (current && estimateTokens(next) > target) {
      pieces.push(current);
      current = sentence;
    } else {
      current = next;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

type Block = { kind: "heading" | "paragraph"; text: string };

/**
 * PDF text often has one line per visual line and no blank lines, so paragraph breaks are also
 * inferred from a short line ending a sentence.
 */
export function splitBlocks(pageText: string): Block[] {
  const lines = pageText.split("\n").map((l) => l.trim());
  const typical = median(lines.filter((l) => l.length > 20).map((l) => l.length));
  const blocks: Block[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) blocks.push({ kind: "paragraph", text: current.join(" ").replace(/\s+/g, " ").trim() });
    current = [];
  };

  lines.forEach((line, i) => {
    if (!line) return flush();
    const prev = lines[i - 1] ?? "";
    const next = lines[i + 1] ?? "";
    const standalone = !prev || !next || current.length === 0;
    if (looksLikeHeading(line) && (standalone || line.length < typical * 0.6)) {
      flush();
      blocks.push({ kind: "heading", text: line.replace(/\s+/g, " ") });
      return;
    }
    if (
      current.length &&
      /[.!?:]["'\u201d)]?$/.test(prev) &&
      typical > 0 &&
      prev.length < typical * 0.75 &&
      /^[A-Z0-9("\u201c]/.test(line)
    ) {
      flush();
    }
    current.push(line);
  });
  flush();
  return blocks;
}

function trailingOverlap(unit: Unit, overlapTokens: number): Unit | null {
  if (overlapTokens <= 0) return null;
  const sentences = splitSentences(unit.text);
  const picked: string[] = [];
  let tokens = 0;
  for (let i = sentences.length - 1; i >= 0; i--) {
    const t = estimateTokens(sentences[i]);
    if (tokens + t > overlapTokens) break;
    picked.unshift(sentences[i]);
    tokens += t;
  }
  if (!picked.length) return null;
  const text = picked.join(" ");
  return { text, page: unit.page, section: unit.section, tokens: estimateTokens(text), overlap: true };
}

/**
 * Chunks cleaned pages by paragraph and section (~500-800 tokens with a small sentence overlap),
 * keeping the start/end page and the current section heading on each chunk.
 */
export function chunkPages(pages: ExtractedPage[], options: ChunkOptions = {}): ChunkDraft[] {
  const opts = { ...DEFAULTS, ...options };
  const units: (Unit | { heading: string })[] = [];
  let section: string | null = null;

  for (const { page, text } of pages) {
    for (const block of splitBlocks(text)) {
      if (block.kind === "heading") {
        section = block.text;
        units.push({ heading: block.text });
        continue;
      }
      const parts =
        estimateTokens(block.text) > opts.maxTokens
          ? splitLong(block.text, Math.max(50, Math.floor(opts.targetTokens / 4)), opts.maxTokens)
          : [block.text];
      for (const part of parts) units.push({ text: part, page, section, tokens: estimateTokens(part) });
    }
  }

  const chunks: ChunkDraft[] = [];
  let current: Unit[] = [];
  const fresh = () => current.filter((u) => !u.overlap);
  const tokensOf = (list: Unit[]) => list.reduce((n, u) => n + u.tokens, 0);

  const flush = (carryOverlap: boolean) => {
    const content = fresh();
    if (!content.length) {
      current = [];
      return;
    }
    const text = current.map((u) => u.text).join("\n\n");
    chunks.push({
      index: chunks.length,
      page: current[0].page,
      pageEnd: current[current.length - 1].page,
      section: content[0].section,
      text,
      tokenCount: estimateTokens(text),
    });
    const seed = carryOverlap ? trailingOverlap(current[current.length - 1], opts.overlapTokens) : null;
    current = seed ? [seed] : [];
  };

  for (const unit of units) {
    if ("heading" in unit) {
      if (tokensOf(fresh()) >= Math.min(150, opts.minTokens)) flush(false);
      else current = fresh();
      continue;
    }
    if (fresh().length && tokensOf(current) + unit.tokens > opts.maxTokens) flush(true);
    if (!fresh().length && tokensOf(current) + unit.tokens > opts.maxTokens) current = [];
    current.push(unit);
    if (tokensOf(current) >= opts.targetTokens) flush(true);
  }
  flush(false);

  return mergeTinyTail(chunks, opts.minTokens, opts.maxTokens);
}

function mergeTinyTail(chunks: ChunkDraft[], minTokens: number, maxTokens: number): ChunkDraft[] {
  if (chunks.length < 2) return chunks;
  const last = chunks[chunks.length - 1];
  const prev = chunks[chunks.length - 2];
  if (last.tokenCount >= minTokens / 3 || last.section !== prev.section) return chunks;
  const text = `${prev.text}\n\n${last.text}`;
  if (estimateTokens(text) > maxTokens * 1.1) return chunks;
  return [
    ...chunks.slice(0, -2),
    { ...prev, pageEnd: last.pageEnd, text, tokenCount: estimateTokens(text) },
  ];
}

/** One or more chunks for an abstract-only document (no page numbers). */
export function chunkAbstract(abstract: string, options: ChunkOptions = {}): ChunkDraft[] {
  const text = abstract
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s*abstract[:.\s]+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return [];
  return chunkPages([{ page: 0, text }], options).map((chunk) => ({
    ...chunk,
    page: null,
    pageEnd: null,
    section: "Abstract",
  }));
}
