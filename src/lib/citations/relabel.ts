/**
 * Document-wide relabelling of a finished document's references. Chapters are written one at a time, each
 * with its own context, so their in-text labels cannot know about a clash in another chapter (two "Eze, 2021"
 * works, two authors called Okeke). Once every chapter is written, this decides the labels for the whole
 * document: the cited sources, in reference-list order. Pure.
 */
import { harvardReferenceParts, joinReferenceParts } from "@/lib/ai/citations";
import type { StoredReference } from "@/lib/generation/types";
import { authorNames, type PaperRow } from "@/lib/rag/source-record";
import { referenceSortKey } from "./reference";
import { DEFAULT_SPEC, labelSources, type CitationSpec } from "./render";

export function relabelReferences(
  entries: StoredReference[],
  papers: Map<string, PaperRow & { corporateAuthor?: boolean }>,
  spec: CitationSpec = DEFAULT_SPEC,
): StoredReference[] {
  const cited = entries.filter((e) => e.cited && papers.has(e.paperId));
  const sources = cited
    .map((e) => {
      const p = papers.get(e.paperId)!;
      return {
        key: e.paperId,
        title: p.title,
        authors: authorNames(p.authors),
        year: p.year,
        sourceType: p.sourceType ?? null,
        corporateAuthor: Boolean(p.corporateAuthor),
        sort: referenceSortKey({ title: p.title, authors: authorNames(p.authors), year: p.year, venue: null, doi: null, landingUrl: null, corporateAuthor: Boolean(p.corporateAuthor) }),
      };
    })
    .sort((a, b) => a.sort.localeCompare(b.sort, "en-GB"));
  const labels = labelSources(sources, spec);
  return entries.map((e) => {
    const label = labels.get(e.paperId);
    const paper = papers.get(e.paperId);
    if (!label || !paper) return e;
    const { inTextLater, ...rest } = e;
    void inTextLater;
    const text = joinReferenceParts(
      harvardReferenceParts(
        { authors: authorNames(paper.authors), year: paper.year, title: paper.title, venue: paper.venue, doi: paper.doi, landingUrl: paper.landingUrl },
        label.inText,
      ),
    );
    return { ...rest, inText: label.inText, text, ...(label.inTextLater ? { inTextLater: label.inTextLater } : {}) };
  });
}
