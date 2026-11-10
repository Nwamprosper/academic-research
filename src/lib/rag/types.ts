import type { CiteMeta } from "@/lib/uploads/cite-meta";
/** "upload": text extracted from a file the user uploaded into the project. */
export type DocumentSource = "pdf" | "abstract" | "upload";

/** Retrieval key for an uploaded file's chunks (`ContextChunk.paperId` holds this for upload chunks). */
export function fileSourceKey(fileId: string): string {
  return `file:${fileId}`;
}

export function fileIdOfKey(key: string): string | null {
  return key.startsWith("file:") ? key.slice(5) : null;
}

/** An uploaded project file as context building and references need it. */
export type FileMeta = { id: string; name: string; kind: string; cite?: CiteMeta | null };

/** The subset of a `Paper` row that grounding and references are built from. */
export type PaperMeta = {
  id: string;
  title: string;
  authors: { name: string }[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  landingUrl: string | null;
  isOpenAccess: boolean;
  oaPdfUrl: string | null;
  abstract: string | null;
};

export type ExtractedPage = { page: number; text: string };

export type ChunkDraft = {
  /** 0-based position within its document; becomes `c{index}` in source ids. */
  index: number;
  /** 1-based start page; null for abstract-only chunks. */
  page: number | null;
  pageEnd: number | null;
  section: string | null;
  text: string;
  tokenCount: number;
};

/** A chunk as handed to context building, usually a vector-search hit. */
export type ContextChunk = ChunkDraft & {
  /** Paper id, or `file:<projectFileId>` for chunks of an uploaded file (see `fileSourceKey`). */
  paperId: string;
  /** `Chunk.id` once stored; null for chunks built on the fly. */
  chunkId: string | null;
  source: DocumentSource;
  /** Cosine similarity from retrieval (higher is closer). */
  score?: number;
};
