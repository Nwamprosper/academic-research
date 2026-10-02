import "server-only";
import type { PaperDraft } from "./types";

const CONCURRENCY = 5;

type UnpaywallResponse = {
  best_oa_location?: { url_for_pdf?: string | null } | null;
};

async function lookupPdf(doi: string, email: string): Promise<string | null> {
  try {
    const response = await fetch(
      `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(email)}`,
      { signal: AbortSignal.timeout(8_000), cache: "no-store" },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as UnpaywallResponse;
    return data.best_oa_location?.url_for_pdf?.trim() || null;
  } catch {
    return null;
  }
}

/** Finds a legitimate PDF for open-access hits that arrived without one. */
export async function enrichWithUnpaywall(drafts: PaperDraft[]): Promise<PaperDraft[]> {
  const email = process.env.UNPAYWALL_EMAIL?.trim();
  // Unpaywall rejects placeholder addresses with 422.
  if (!email || email.endsWith("@example.com")) return drafts;

  const targets = drafts.filter((d) => d.doi && d.isOpenAccess && !d.oaPdfUrl);
  const found = new Map<string, string>();

  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const batch = targets.slice(i, i + CONCURRENCY);
    const urls = await Promise.all(batch.map((d) => lookupPdf(d.doi!, email)));
    batch.forEach((d, j) => {
      if (urls[j]) found.set(d.key, urls[j]);
    });
  }

  if (found.size === 0) return drafts;

  return drafts.map((draft) => {
    const pdf = found.get(draft.key);
    return pdf ? { ...draft, oaPdfUrl: pdf, sources: [...draft.sources, "unpaywall"] } : draft;
  });
}
