import "server-only";
import type { PaperDraft } from "./types";

const BATCH_URL = "https://api.semanticscholar.org/graph/v1/paper/batch";

type S2Paper = {
  paperId?: string;
  abstract?: string | null;
  openAccessPdf?: { url?: string | null } | null;
} | null;

/**
 * Fills a missing abstract or open-access PDF from Semantic Scholar, matched by DOI.
 * OpenAlex stays the base record; nothing it already returned is overwritten.
 */
export async function enrichWithSemanticScholar(drafts: PaperDraft[]): Promise<PaperDraft[]> {
  const apiKey = process.env.SEMANTIC_SCHOLAR_API_KEY;
  if (!apiKey) return drafts;

  const targets = drafts.filter((d) => d.doi && (!d.abstract || !d.oaPdfUrl));
  if (targets.length === 0) return drafts;

  let papers: S2Paper[];
  try {
    const response = await fetch(`${BATCH_URL}?fields=paperId,abstract,openAccessPdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({ ids: targets.map((d) => `DOI:${d.doi}`) }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) {
      console.warn(`Semantic Scholar enrichment skipped: ${response.status}`);
      return drafts;
    }
    papers = (await response.json()) as S2Paper[];
  } catch (error) {
    console.warn("Semantic Scholar enrichment skipped:", (error as Error).message);
    return drafts;
  }

  const byKey = new Map<string, S2Paper>();
  targets.forEach((d, i) => byKey.set(d.key, papers[i] ?? null));

  return drafts.map((draft) => {
    const paper = byKey.get(draft.key);
    if (!paper) return draft;

    const abstract = draft.abstract ?? (paper.abstract?.trim() || null);
    const s2Pdf = paper.openAccessPdf?.url?.trim() || null;
    const oaPdfUrl = draft.oaPdfUrl ?? s2Pdf;
    const usedS2 = abstract !== draft.abstract || oaPdfUrl !== draft.oaPdfUrl;

    return {
      ...draft,
      semanticScholarId: paper.paperId ?? draft.semanticScholarId,
      abstract,
      oaPdfUrl,
      isOpenAccess: draft.isOpenAccess || Boolean(oaPdfUrl),
      sources: usedS2 ? [...draft.sources, "semantic_scholar"] : draft.sources,
    };
  });
}
