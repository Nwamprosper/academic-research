import { dedupeChunks } from "./source-record";
import { estimateTokens } from "./tokens";
import { citeComplete, displayTitle } from "@/lib/uploads/cite-meta";
import { fileSourceKey, type ContextChunk, type DocumentSource, type FileMeta, type PaperMeta } from "./types";

export type SourceBasis = DocumentSource | "none";

/** "P": a selected paper; "F": a file the user uploaded into the project. */
export type SourcePrefix = "P" | "F";

export type SourceRef = {
  /** `P3:c12` or `F2:c3` */
  id: string;
  /** `[P3:c12 p.5]` — exactly what the model is told to copy. */
  label: string;
  prefix: SourcePrefix;
  /** P-number or F-number. */
  paperNumber: number;
  /** Paper id, or `file:<projectFileId>` for uploaded files. */
  paperId: string;
  /** Set for uploaded files. */
  fileId: string | null;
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

export type ContextFile = {
  number: number;
  /** `F2` */
  id: string;
  file: FileMeta;
  chunkCount: number;
};

export type BuiltContext = {
  text: string;
  papers: ContextPaper[];
  /** Uploaded files offered as sources (F-numbers); empty when none. */
  files: ContextFile[];
  sources: SourceRef[];
  tokenCount: number;
  /** Retrieved chunks left out to fit the budget. */
  droppedChunks: number;
};

export type BuildContextInput = {
  /** Order defines P-numbers (P1 = first). Pass the project's pick order for stable ids. */
  papers: PaperMeta[];
  /** Order defines F-numbers (F1 = first uploaded). Their chunks carry `paperId = file:<id>`. */
  files?: FileMeta[];
  chunks: ContextChunk[];
  maxTokens: number;
};

export function sourceId(paperNumber: number, chunkIndex: number, prefix: SourcePrefix = "P"): string {
  return `${prefix}${paperNumber}:c${chunkIndex}`;
}

export function sourceLabel(paperNumber: number, chunkIndex: number, page: number | null, prefix: SourcePrefix = "P"): string {
  return `[${sourceId(paperNumber, chunkIndex, prefix)}${page != null ? ` p.${page}` : ""}]`;
}

const BASIS_TEXT: Record<SourceBasis, string> = {
  pdf: "full text (open-access PDF)",
  abstract: "abstract and metadata only",
  upload: "text of a file uploaded by the user",
  none: "metadata only (no abstract or full text available; do not cite for findings)",
};

function escapeSourceText(text: string): string {
  return text.replace(/<\/?\s*(sources|paper|chunk|file)\b[^>]*>/gi, "");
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

function fileHeader(f: ContextFile): string {
  const cite = f.file.cite;
  if (citeComplete(cite)) {
    return [
      `<file id="${f.id}" basis="${BASIS_TEXT.upload}">`,
      `Title: ${attr(escapeSourceText(cite.title ?? ""))}`,
      `Authors: ${formatAuthorsShort(cite.authors.map((name) => ({ name })))}`,
      `Year: ${cite.year}`,
      ...(cite.source ? [`Source: ${attr(escapeSourceText(cite.source))}`] : []),
      "Status: a document supplied by the user; its details above are verified.",
    ].join("\n");
  }
  return [
    `<file id="${f.id}" basis="${BASIS_TEXT.upload}">`,
    `Title: ${attr(escapeSourceText(displayTitle(f.file.name, f.file.cite)))}`,
    "Status: unpublished document supplied by the user (not a published study; no authors or year are known).",
  ].join("\n");
}

function chunkBlock(ref: SourceRef, text: string): string {
  const pages =
    ref.page == null ? "" : ` pages="${ref.pageEnd && ref.pageEnd !== ref.page ? `${ref.page}-${ref.pageEnd}` : ref.page}"`;
  const section = ref.section ? ` section="${attr(ref.section)}"` : "";
  return `<chunk cite="${ref.label}"${section}${pages}>\n${escapeSourceText(text)}\n</chunk>`;
}

const CHUNK_OVERHEAD_TOKENS = 20;

type Entry =
  | { type: "paper"; key: string; number: number; paper: PaperMeta }
  | { type: "file"; key: string; number: number; file: FileMeta };

/**
 * Builds the sources block the model may cite from. Chunks are picked round-robin across papers and
 * uploaded files (best score first) so every source gets represented before any gets a second chunk,
 * then printed in document order under each paper's verified metadata (or the file's name).
 */
export function buildContext({ papers, files = [], chunks, maxTokens }: BuildContextInput): BuiltContext {
  const entries: Entry[] = [
    ...papers.map((paper, i): Entry => ({ type: "paper", key: paper.id, number: i + 1, paper })),
    ...files.map((file, i): Entry => ({ type: "file", key: fileSourceKey(file.id), number: i + 1, file })),
  ];
  const known = new Set(entries.map((e) => e.key));
  const byKey = new Map<string, ContextChunk[]>();
  const seen = new Set<string>();
  // Identical and near-identical passages (the same paper held twice, or a preprint and its published copy) go in once.
  for (const chunk of dedupeChunks(chunks.filter((c) => known.has(c.paperId)))) {
    const key = `${chunk.paperId}:${chunk.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = byKey.get(chunk.paperId) ?? [];
    list.push(chunk);
    byKey.set(chunk.paperId, list);
  }
  for (const list of byKey.values()) list.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  const headerTokens =
    papers.reduce((n, p) => n + estimateTokens(paperHeader({ number: 0, id: "P00", paper: p, basis: "abstract", chunkCount: 0 })), 0) +
    files.reduce((n, f) => n + estimateTokens(fileHeader({ number: 0, id: "F00", file: f, chunkCount: 0 })), 0);
  let budget = maxTokens - headerTokens - 20;
  const selected = new Map<string, ContextChunk[]>();
  const queues = entries.map((e) => [...(byKey.get(e.key) ?? [])]);
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (let i = 0; i < entries.length; i++) {
      const next = queues[i][0];
      if (!next) continue;
      const cost = next.tokenCount || estimateTokens(next.text);
      if (cost + CHUNK_OVERHEAD_TOKENS > budget) {
        queues[i] = [];
        continue;
      }
      queues[i].shift();
      budget -= cost + CHUNK_OVERHEAD_TOKENS;
      const list = selected.get(entries[i].key) ?? [];
      list.push(next);
      selected.set(entries[i].key, list);
      progressed = true;
    }
  }

  const contextPapers: ContextPaper[] = [];
  const contextFiles: ContextFile[] = [];
  const sources: SourceRef[] = [];
  const blocks: string[] = [];
  let kept = 0;

  for (const entry of entries) {
    const picked = (selected.get(entry.key) ?? []).sort((a, b) => a.index - b.index);
    kept += picked.length;
    const prefix: SourcePrefix = entry.type === "paper" ? "P" : "F";
    let parts: string[];
    if (entry.type === "paper") {
      const basis: SourceBasis = picked.some((c) => c.source === "pdf") ? "pdf" : picked.length ? "abstract" : "none";
      const cp: ContextPaper = { number: entry.number, id: `P${entry.number}`, paper: entry.paper, basis, chunkCount: picked.length };
      contextPapers.push(cp);
      parts = [paperHeader(cp)];
    } else {
      const cf: ContextFile = { number: entry.number, id: `F${entry.number}`, file: entry.file, chunkCount: picked.length };
      contextFiles.push(cf);
      // A file with no retrieved text adds nothing the model may cite.
      if (!picked.length) continue;
      parts = [fileHeader(cf)];
    }
    for (const chunk of picked) {
      const ref: SourceRef = {
        id: sourceId(entry.number, chunk.index, prefix),
        label: sourceLabel(entry.number, chunk.index, chunk.page, prefix),
        prefix,
        paperNumber: entry.number,
        paperId: entry.key,
        fileId: entry.type === "file" ? entry.file.id : null,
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
    parts.push(entry.type === "paper" ? "</paper>" : "</file>");
    blocks.push(parts.join("\n"));
  }

  const text = `<sources>\n${blocks.join("\n\n")}\n</sources>`;
  return {
    text,
    papers: contextPapers,
    files: contextFiles,
    sources,
    tokenCount: estimateTokens(text),
    droppedChunks: seen.size - kept,
  };
}
