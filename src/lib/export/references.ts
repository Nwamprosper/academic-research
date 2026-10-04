/**
 * Reference entries for a printed export in the chosen style, built from stored Paper metadata only.
 * Uploaded files read "Unpublished document: <file name>" in both styles. Pure.
 */
import {
  apaInTextLabel,
  apaReferenceParts,
  harvardReferenceParts,
  joinReferenceParts,
  type CitationStyleId,
  type ReferenceParts,
  type ReferencePaper,
} from "@/lib/ai/citations";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { fileIdOfRef, type SourceBasis, type StoredReference } from "@/lib/generation/types";

export type PrintReference = {
  /** `StoredReference.paperId` (a Paper id or `file:<id>`), as used in cite tokens. */
  key: string;
  inText: string;
  parts: ReferenceParts;
  basis: SourceBasis;
  cited: boolean;
};

export function isCitationStyle(value: unknown): value is CitationStyleId {
  return value === "harvard" || value === "apa";
}

export function buildPrintReferences(
  stored: StoredReference[],
  papers: Map<string, ReferencePaper>,
  style: CitationStyleId,
): PrintReference[] {
  return stored.map((ref) => {
    const base = { key: ref.paperId, basis: ref.basis, cited: ref.cited };
    if (fileIdOfRef(ref.paperId)) {
      return { ...base, inText: ref.inText, parts: { lead: UPLOADS_COPY.unpublishedDocument(ref.title), venue: null, tail: "" } };
    }
    const paper = papers.get(ref.paperId);
    const inText = style === "apa" ? apaInTextLabel(ref.inText) : ref.inText;
    if (!paper) return { ...base, inText, parts: { lead: ref.text, venue: null, tail: "" } };
    const parts = style === "apa" ? apaReferenceParts(paper, ref.inText) : harvardReferenceParts(paper, ref.inText);
    return { ...base, inText, parts };
  });
}

/**
 * Stored references (kept in Harvard form) re-rendered in the chosen style for the output page and the
 * clipboard: in-text labels ("Smith & Jones, 2021" in APA) and reference text. Uploaded files are unchanged.
 */
export function styleReferences(stored: StoredReference[], papers: Map<string, ReferencePaper>, style: CitationStyleId): StoredReference[] {
  if (style === "harvard") return stored;
  const printed = buildPrintReferences(stored, papers, style);
  return stored.map((ref, i) => {
    if (fileIdOfRef(ref.paperId)) return ref;
    const paper = papers.get(ref.paperId);
    return { ...ref, inText: printed[i].inText, text: paper ? joinReferenceParts(printed[i].parts) : ref.text };
  });
}

/** The stored style value, or APA (the default) when it is missing or unknown. */
export function citationStyleOf(value: unknown): CitationStyleId {
  return isCitationStyle(value) ? value : "apa";
}

/**
 * Cited entries for the reference list: papers alphabetically, then uploaded files alphabetically. With
 * `appearance` (keys in order of first citation) the list follows that order instead.
 */
export function referenceList(refs: PrintReference[], appearance?: string[]): PrintReference[] {
  const cited = refs.filter((r) => r.cited);
  if (appearance) {
    const rank = new Map(appearance.map((key, i) => [key, i]));
    return [...cited].sort((a, b) => (rank.get(a.key) ?? Infinity) - (rank.get(b.key) ?? Infinity));
  }
  const sort = (list: PrintReference[]) =>
    [...list].sort((a, b) => joinReferenceParts(a.parts).localeCompare(joinReferenceParts(b.parts), "en-GB"));
  return [...sort(cited.filter((r) => r.basis !== "upload")), ...sort(cited.filter((r) => r.basis === "upload"))];
}
