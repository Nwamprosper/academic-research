import { estimateTokens } from "./tokens";
import type { ContextChunk, DocumentSource, PaperMeta } from "./types";

export type SourceBasis = DocumentSource | "none";

export type SourceRef = {
  /** `P3:c12` */
  id: string;
  /** `[P3:c12 p.5]` — exactly what the model is told to copy. */
  label: string;
  paperNumber: number;
  paperId: string;
  chunkId: string | null;
  chunkIndex: number;
  page: number | null;
  pageEnd: number | null;
  section: string | null;
  source: DocumentSource;
};

export type ContextPaper = {
  number: number;
  /** `P3` */
  id: string;
  paper: PaperMeta;
  basis: SourceBasis;
  chunkCount: number;
};

export type BuiltContext = {
  text: string;
  papers: ContextPaper[];
  sources: SourceRef[];
  tokenCount: number;
  /** Retrieved chunks left out to fit the budget. */
  droppedChunks: number;
};

export type BuildContextInput = {
  /** Order defines P-numbers (P1 = first). Pass the project's pick order for stable ids. */
  papers: PaperMeta[];
  chunks: ContextChunk[];
  maxTokens: number;
};

export function sourceId(paperNumber: number, chunkIndex: number): string {
  return `P${paperNumber}:c${chunkIndex}`;
}

export function sourceLabel(paperNumber: number, chunkIndex: number, page: number | null): string {
  return `[${sourceId(paperNumber, chunkIndex)}${page != null ? ` p.${page}` : ""}]`;
}

const BASIS_TEXT: Record<SourceBasis, string> = {
  pdf: "full text (open-access PDF)",
  abstract: "abstract and metadata only",
  none: "metadata only (no abstract or full text available; do not cite for findings)",
};

function escapeSourceText(text: string): string {
  return text.replace(/<\/?\s*(sources|paper|chunk)\b[^>]*>/gi, "");
}

function attr(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/"/g, "'");
}

export function formatAuthorsShort(authors: { name: string }[], max = 6): string {
  if (!authors.length) return "Not reported";
  const names = authors.slice(0, max).map((a) => a.name);
  return authors.length > max ? `${names.join(", ")}, et al.` : names.join(", ");
}

function paperHeader(p: ContextPaper): string {
  const { paper } = p;
  return [
    `<paper id="${p.id}" basis="${BASIS_TEXT[p.basis]}">`,
    `Title: ${escapeSourceText(paper.title)}`,
    `Authors: ${formatAuthorsShort(paper.authors)}`,
    `Year: ${paper.year ?? "Not reported"}`,
    `Venue: ${paper.venue ?? "Not reported"}`,
    `DOI: ${paper.doi ?? "Not reported"}`,
  ].join("\n");
}

function chunkBlock(ref: SourceRef, text: string): string {
  const pages =
    ref.page == null ? "" : ` pages="${ref.pageEnd && ref.pageEnd !== ref.page ? `${ref.page}-${ref.pageEnd}` : ref.page}"`;
  const section = ref.section ? ` section="${attr(ref.section)}"` : "";
  return `<chunk cite="${ref.label}"${section}${pages}>\n${escapeSourceText(text)}\n</chunk>`;
}

const CHUNK_OVERHEAD_TOKENS = 20;

/**
 * Builds the sources block the model may cite from. Chunks are picked round-robin across papers
 * (best score first) so every paper gets represented before any paper gets a second chunk, then
 * printed in document order under each paper's verified metadata.
 */
export function buildContext({ papers, chunks, maxTokens }: BuildContextInput): BuiltContext {
  const numberOf = new Map(papers.map((p, i) => [p.id, i + 1]));
  const byPaper = new Map<string, ContextChunk[]>();
  const seen = new Set<string>();
  for (const chunk of chunks) {
    if (!numberOf.has(chunk.paperId)) continue;
    const key = `${chunk.paperId}:${chunk.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = byPaper.get(chunk.paperId) ?? [];
    list.push(chunk);
    byPaper.set(chunk.paperId, list);
  }
  for (const list of byPaper.values()) list.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  const headerTokens = papers.reduce((n, p) => n + estimateTokens(paperHeader({ number: 0, id: "P00", paper: p, basis: "abstract", chunkCount: 0 })), 0);
  let budget = maxTokens - headerTokens - 20;
  const selected = new Map<string, ContextChunk[]>();
  const queues = papers.map((p) => [...(byPaper.get(p.id) ?? [])]);
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (let i = 0; i < papers.length; i++) {
      const next = queues[i][0];
      if (!next) continue;
      const cost = next.tokenCount || estimateTokens(next.text);
      if (cost + CHUNK_OVERHEAD_TOKENS > budget) {
        queues[i] = [];
        continue;
      }
      queues[i].shift();
      budget -= cost + CHUNK_OVERHEAD_TOKENS;
      const list = selected.get(papers[i].id) ?? [];
      list.push(next);
      selected.set(papers[i].id, list);
      progressed = true;
    }
  }

  const contextPapers: ContextPaper[] = [];
  const sources: SourceRef[] = [];
  const blocks: string[] = [];
  let kept = 0;

  papers.forEach((paper, i) => {
    const number = i + 1;
    const picked = (selected.get(paper.id) ?? []).sort((a, b) => a.index - b.index);
    kept += picked.length;
    const basis: SourceBasis = picked.some((c) => c.source === "pdf") ? "pdf" : picked.length ? "abstract" : "none";
    const cp: ContextPaper = { number, id: `P${number}`, paper, basis, chunkCount: picked.length };
    contextPapers.push(cp);

    const parts = [paperHeader(cp)];
    for (const chunk of picked) {
      const ref: SourceRef = {
        id: sourceId(number, chunk.index),
        label: sourceLabel(number, chunk.index, chunk.page),
        paperNumber: number,
        paperId: paper.id,
        chunkId: chunk.chunkId,
        chunkIndex: chunk.index,
        page: chunk.page,
        pageEnd: chunk.pageEnd ?? chunk.page,
        section: chunk.section,
        source: chunk.source,
      };
      sources.push(ref);
      parts.push(chunkBlock(ref, chunk.text));
    }
    parts.push("</paper>");
    blocks.push(parts.join("\n"));
  });

  const text = `<sources>\n${blocks.join("\n\n")}\n</sources>`;
  return {
    text,
    papers: contextPapers,
    sources,
    tokenCount: estimateTokens(text),
    droppedChunks: seen.size - kept,
  };
}
