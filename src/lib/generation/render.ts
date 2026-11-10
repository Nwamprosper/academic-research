import { buildInTextLabels, formatReference, type CitationReport } from "@/lib/ai/citations";
import type { AcademicSummary, DetailedSummary } from "@/lib/ai/prompts/schemas";
import { citeComplete, displayTitle } from "@/lib/uploads/cite-meta";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import type { ContextFile, ContextPaper } from "@/lib/rag/context";
import { fileRefKey, formatCiteToken, type CiteToken, type StoredReference, type StoredValidation } from "./types";

const DETAILED_FIELDS: [keyof DetailedSummary, string][] = [
  ["objective", "Objective"],
  ["researchProblem", "Research problem"],
  ["methodology", "Methodology"],
  ["samplePopulation", "Sample and population"],
  ["keyFindings", "Key findings"],
  ["conclusions", "Conclusions"],
  ["limitations", "Limitations"],
  ["recommendations", "Recommendations"],
  ["keyConcepts", "Key concepts"],
  ["keyStatistics", "Key statistics"],
];

const ACADEMIC_FIELDS: [keyof AcademicSummary, string][] = [
  ["introduction", "Introduction"],
  ["problem", "Problem"],
  ["objectives", "Objectives"],
  ["method", "Method"],
  ["results", "Results"],
  ["discussion", "Discussion"],
  ["conclusion", "Conclusion"],
];

function block(heading: string, body: string): string {
  return `#### ${heading}\n\n${body.trim()}`;
}

function list(items: string[]): string {
  return items.map((item) => `- ${item.trim()}`).join("\n");
}

/** Structured summaries become Markdown with the model's source markers kept in place. */
export function detailedSummaryToMarkdown(data: DetailedSummary): string {
  return DETAILED_FIELDS.map(([key, heading]) => {
    if (key === "keyStatistics") {
      const stats = data.keyStatistics;
      return block(heading, stats.length ? list(stats.map((s) => `${s.statistic}: ${s.context}`)) : "Not reported in the source.");
    }
    if (key === "keyConcepts") {
      return block(heading, data.keyConcepts.length ? data.keyConcepts.join("; ") : "Not reported in the source.");
    }
    const value = data[key];
    return block(heading, Array.isArray(value) ? list(value) : value);
  }).join("\n\n");
}

export function academicSummaryToMarkdown(data: AcademicSummary): string {
  return ACADEMIC_FIELDS.map(([key, heading]) => block(heading, data[key])).join("\n\n");
}

/**
 * Replaces every source marker that the validator saw with a cite token holding the resolved
 * paper ids and pages. Positions come from the report, so it must be built from the same text.
 */
export function toDisplayContent(text: string, report: CitationReport, options: { dropInvalid?: boolean } = {}): string {
  let out = text;
  for (const marker of [...report.markers].sort((a, b) => b.start - a.start)) {
    const token: CiteToken = { refs: [], invalid: 0, ...(marker.refs.some((r) => r.narrative) ? { narrative: true } : {}) };
    const seen = new Set<string>();
    for (const ref of marker.refs) {
      const sourceKey = ref.paperId ?? (ref.fileId ? fileRefKey(ref.fileId) : null);
      if (ref.status === "invalid" || !sourceKey) {
        token.invalid++;
        continue;
      }
      const key = `${sourceKey}@${ref.resolvedPage ?? "-"}`;
      if (seen.has(key)) continue;
      seen.add(key);
      token.refs.push({ paperId: sourceKey, page: ref.resolvedPage });
    }
    if (options.dropInvalid) {
      // A marker that could not be verified never reaches the document: it is removed, not flagged.
      token.invalid = 0;
      if (!token.refs.length) {
        let start = marker.start;
        while (start > 0 && out[start - 1] === " ") start--;
        out = out.slice(0, start) + out.slice(marker.end);
        continue;
      }
    }
    out = out.slice(0, marker.start) + formatCiteToken(token) + out.slice(marker.end);
  }
  return out;
}

/**
 * Reference list for every selected paper (flagged when cited), from stored metadata only, followed by
 * the project's uploaded files as "Unpublished document: <file name>" (never as Harvard references).
 */
export function buildReferences(
  papers: ContextPaper[],
  citedPaperIds: Iterable<string>,
  files: ContextFile[] = [],
  citedFileIds: Iterable<string> = [],
): StoredReference[] {
  const cited = new Set(citedPaperIds);
  const citedFiles = new Set(citedFileIds);
  // A file with verified details is labelled like a paper (and shares the a/b suffixes with papers of the same author and year).
  const detailed = files.filter((f) => citeComplete(f.file.cite));
  const asPaper = (f: ContextFile): ContextPaper =>
    ({ number: 10_000 + f.number, id: f.id, chunkCount: f.chunkCount, basis: "pdf", paper: { id: f.file.id, title: f.file.cite!.title, authors: f.file.cite!.authors.map((name) => ({ name })), year: f.file.cite!.year, venue: f.file.cite!.source, doi: f.file.cite!.doi, landingUrl: null, isOpenAccess: false, oaPdfUrl: null, abstract: null } }) as ContextPaper;
  const labels = buildInTextLabels([...papers, ...detailed.map(asPaper)]);
  const paperRefs = papers
    .map((p): StoredReference => {
      const inText = labels.get(p.number)!;
      return {
        paperId: p.paper.id,
        inText,
        text: formatReference(p, inText),
        title: p.paper.title,
        doi: p.paper.doi,
        url: p.paper.doi ? `https://doi.org/${p.paper.doi}` : p.paper.landingUrl,
        basis: p.basis,
        cited: cited.has(p.paper.id),
      };
    })
    .sort((a, b) => a.text.localeCompare(b.text, "en-GB"));
  const fileRefs = files
    .map((f): StoredReference => {
      const cite = f.file.cite;
      if (citeComplete(cite)) {
        const inText = labels.get(10_000 + f.number)!;
        return {
          paperId: fileRefKey(f.file.id),
          inText,
          text: formatReference(asPaper(f), inText),
          title: cite.title,
          doi: cite.doi,
          url: cite.doi ? `https://doi.org/${cite.doi}` : null,
          basis: "upload",
          cited: citedFiles.has(f.file.id),
          cite: { authors: cite.authors, year: cite.year, title: cite.title, source: cite.source, doi: cite.doi, volume: cite.volume, issue: cite.issue, pages: cite.pages },
        };
      }
      // Details unknown: cited as an unpublished document under the student's title, never as "PDF 1".
      const title = displayTitle(f.file.name, cite);
      return { paperId: fileRefKey(f.file.id), inText: title, text: UPLOADS_COPY.unpublishedDocument(title), title, doi: null, url: null, basis: "upload", cited: citedFiles.has(f.file.id) };
    })
    .sort((a, b) => a.text.localeCompare(b.text, "en-GB"));
  return [...paperRefs, ...fileRefs];
}

export function summariseReport(
  report: CitationReport,
  extra: { regenerated: boolean; papersWithoutText: string[]; lowRelevance: boolean },
): StoredValidation {
  return {
    ok: report.ok,
    regenerated: extra.regenerated,
    totalRefs: report.totalRefs,
    validRefs: report.validRefs,
    repairedRefs: report.repairedRefs,
    invalidRefs: report.invalidRefs,
    uncitedSentenceCount: report.uncitedSentenceCount,
    sentenceCount: report.sentenceCount,
    uncitedSentences: report.uncitedSentences.slice(0, 10),
    freeformCitations: report.freeformCitations.slice(0, 10),
    unknownDois: report.unknownDois.slice(0, 10),
    papersWithoutText: extra.papersWithoutText,
    lowRelevance: extra.lowRelevance,
  };
}

/** Merges per-section validations (summaries) into one. */
export function mergeValidations(parts: StoredValidation[]): StoredValidation {
  const sum = (key: keyof StoredValidation) => parts.reduce((n, p) => n + (p[key] as number), 0);
  return {
    ok: parts.every((p) => p.ok),
    regenerated: parts.some((p) => p.regenerated),
    totalRefs: sum("totalRefs"),
    validRefs: sum("validRefs"),
    repairedRefs: sum("repairedRefs"),
    invalidRefs: sum("invalidRefs"),
    uncitedSentenceCount: sum("uncitedSentenceCount"),
    sentenceCount: sum("sentenceCount"),
    uncitedSentences: parts.flatMap((p) => p.uncitedSentences).slice(0, 10),
    freeformCitations: parts.flatMap((p) => p.freeformCitations).slice(0, 10),
    unknownDois: [...new Set(parts.flatMap((p) => p.unknownDois))].slice(0, 10),
    papersWithoutText: [...new Set(parts.flatMap((p) => p.papersWithoutText))],
    lowRelevance: parts.some((p) => p.lowRelevance),
  };
}