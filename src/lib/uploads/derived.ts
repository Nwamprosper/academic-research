/** Stored form of extracted text: pages (or slides) separated by a form feed, so citations keep page numbers. */
import { chunkPages } from "@/lib/rag/chunk";
import type { ChunkDraft, ExtractedPage } from "@/lib/rag/types";

const PAGE_BREAK = "\n\f\n";

/** Inline storage limit for `ProjectFile.derivedText` (characters); larger text lives only in the derived blob. */
export const INLINE_TEXT_LIMIT = 200_000;
export const PREVIEW_CHARS = 2_000;

export function joinPages(pages: ExtractedPage[]): string {
  return pages.map((p) => `[[page:${p.page}]]\n${p.text.trim()}`).join(PAGE_BREAK);
}

/** Pages from stored text; text without page markers is one unnumbered page. */
export function splitPages(text: string): { pages: ExtractedPage[]; numbered: boolean } {
  if (!text.startsWith("[[page:")) return { pages: [{ page: 1, text }], numbered: false };
  const pages = text
    .split(PAGE_BREAK)
    .map((part) => {
      const m = /^\[\[page:(\d+)\]\]\n?/.exec(part);
      return m ? { page: Number(m[1]), text: part.slice(m[0].length) } : null;
    })
    .filter((p): p is ExtractedPage => p !== null && p.text.trim().length > 0);
  return { pages, numbered: true };
}

/** Readable text (page markers removed) for previews and downloads. */
export function plainOf(text: string): string {
  return text.replace(/\[\[page:\d+\]\]\n?/g, "").replace(/\n\f\n/g, "\n\n").trim();
}

export function previewOf(text: string): string {
  const plain = plainOf(text);
  if (plain.length <= PREVIEW_CHARS) return plain;
  const cut = plain.lastIndexOf(" ", PREVIEW_CHARS);
  return `${plain.slice(0, cut > PREVIEW_CHARS * 0.8 ? cut : PREVIEW_CHARS)}…`;
}

/** Chunks for the search index; unnumbered text gets no page numbers (citations then show none). */
export function chunkDerived(text: string): ChunkDraft[] {
  const { pages, numbered } = splitPages(text);
  const chunks = chunkPages(pages);
  return numbered ? chunks : chunks.map((c) => ({ ...c, page: null, pageEnd: null }));
}
