import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { searchOpenAlex } from "./openalex";
import { enrichWithSemanticScholar } from "./semantic-scholar";
import { enrichWithUnpaywall } from "./unpaywall";
import { normalizeTitle, missingFields, recordOfPaper } from "@/lib/rag/source-record";
import type { PaperDraft, SearchInput, SearchResult } from "./types";

export async function searchAcademicSources(input: SearchInput): Promise<SearchResult> {
  const { drafts, totalResults } = await searchOpenAlex(input);

  const seen = new Set<string>();
  const unique = drafts.filter((d) => (seen.has(d.key) ? false : (seen.add(d.key), true)));

  const enriched = await enrichWithUnpaywall(await enrichWithSemanticScholar(unique));
  return { drafts: enriched, totalResults };
}

/**
 * Upserts drafts by canonical key and returns paper ids in the same order.
 * Enrichment found on an earlier search (abstract, PDF, source ids) is kept if this response lacks it.
 */
export async function upsertPapers(drafts: PaperDraft[]): Promise<string[]> {
  if (drafts.length === 0) return [];

  const existing = await db.paper.findMany({
    where: { key: { in: drafts.map((d) => d.key) } },
    select: { key: true, sources: true },
  });
  const existingSources = new Map(existing.map((p) => [p.key, p.sources]));

  // Not one $transaction: each upsert is idempotent on `key`, and 20 sequential upserts against a
  // remote database can exceed Prisma's 5s transaction timeout.
  const papers = await Promise.all(
    drafts.map((d) => {
      const sources = Array.from(new Set([...(existingSources.get(d.key) ?? []), ...d.sources]));
      // Source record fields: filled from what the search returned, never guessed.
      const record = recordOfPaper({ id: d.key, title: d.title, authors: d.authors, year: d.year, venue: d.venue, doi: d.doi, landingUrl: d.landingUrl });
      const shared = {
        normTitle: normalizeTitle(d.title) || null,
        missingFields: missingFields(record),
        corporateAuthor: record.corporateAuthor,
        title: d.title,
        authors: d.authors as unknown as Prisma.InputJsonValue,
        year: d.year,
        venue: d.venue,
        citedByCount: d.citedByCount,
        isRetracted: d.isRetracted,
        authorCountries: d.authorCountries,
        sources,
      };
      return db.paper.upsert({
        where: { key: d.key },
        create: {
          ...shared,
          key: d.key,
          doi: d.doi,
          openalexId: d.openalexId,
          semanticScholarId: d.semanticScholarId,
          abstract: d.abstract,
          landingUrl: d.landingUrl,
          isOpenAccess: d.isOpenAccess,
          oaPdfUrl: d.oaPdfUrl,
        },
        update: {
          ...shared,
          doi: d.doi ?? undefined,
          openalexId: d.openalexId ?? undefined,
          semanticScholarId: d.semanticScholarId ?? undefined,
          abstract: d.abstract ?? undefined,
          landingUrl: d.landingUrl ?? undefined,
          oaPdfUrl: d.oaPdfUrl ?? undefined,
          ...(d.isOpenAccess ? { isOpenAccess: true } : {}),
        },
        select: { id: true },
      });
    }),
  );

  return papers.map((p) => p.id);
}
