import "server-only";
import { db } from "@/lib/db";
import { fillFacts, loadHelpFacts, type HelpFacts } from "./facts";
import { ensureHelpContent } from "./seed";

export type HelpArticleView = {
  slug: string;
  category: string;
  title: string;
  answer: string;
  body: string;
  related: { slug: string; title: string }[];
  updatedAt: Date;
};

async function facts(): Promise<HelpFacts> {
  await ensureHelpContent();
  return loadHelpFacts();
}

/** One published article with prices and rules filled in from the live config. */
export async function getArticle(slug: string): Promise<HelpArticleView | null> {
  const f = await facts();
  const a = await db.helpArticle.findUnique({ where: { slug } });
  if (!a || !a.published) return null;
  const related = a.related.length ? await db.helpArticle.findMany({ where: { slug: { in: a.related }, published: true }, select: { slug: true, title: true } }) : [];
  return {
    slug: a.slug,
    category: a.category,
    title: fillFacts(a.title, f),
    answer: fillFacts(a.answer, f),
    body: fillFacts(a.body, f),
    related: a.related.map((s) => related.find((r) => r.slug === s)).filter((r): r is { slug: string; title: string } => Boolean(r)),
    updatedAt: a.updatedAt,
  };
}

export async function listArticles(categories?: string[]) {
  const f = await facts();
  const rows = await db.helpArticle.findMany({
    where: { published: true, ...(categories ? { category: { in: categories } } : {}) },
    orderBy: [{ category: "asc" }, { createdAt: "asc" }],
    select: { slug: true, category: true, title: true, answer: true },
  });
  return rows.map((r) => ({ ...r, title: fillFacts(r.title, f), answer: fillFacts(r.answer, f) }));
}

export async function publishedFaq(limit?: number) {
  const f = await facts();
  const rows = await db.faqItem.findMany({ where: { status: "published" }, orderBy: { sort: "asc" }, ...(limit ? { take: limit } : {}), select: { id: true, question: true, answer: true } });
  return rows.map((r) => ({ ...r, question: fillFacts(r.question, f), answer: fillFacts(r.answer, f) }));
}

/** Words of three or more letters, joined for an OR prefix query ("seat:* | id:*"). */
export function toTsQuery(q: string): string | null {
  const words = q
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 8);
  return words.length ? words.map((w) => `${w.replace(/-/g, "")}:*`).join(" | ") : null;
}

/** Postgres full-text search over articles and FAQ, best matches first. */
export async function searchHelp(q: string, limit = 10) {
  const query = toTsQuery(q);
  if (!query) return { articles: [], faq: [] };
  const f = await facts();
  const [articles, faq] = await Promise.all([
    db.$queryRaw<{ slug: string; title: string; answer: string; rank: number }[]>`
      SELECT slug, title, answer,
        ts_rank(setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', answer), 'B') || setweight(to_tsvector('english', body), 'C'), to_tsquery('english', ${query})) AS rank
      FROM "HelpArticle"
      WHERE published = true
        AND (setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', answer), 'B') || setweight(to_tsvector('english', body), 'C')) @@ to_tsquery('english', ${query})
      ORDER BY rank DESC
      LIMIT ${limit}`,
    db.$queryRaw<{ id: string; question: string; answer: string; rank: number }[]>`
      SELECT id, question, answer,
        ts_rank(to_tsvector('english', question || ' ' || answer), to_tsquery('english', ${query})) AS rank
      FROM "FaqItem"
      WHERE status = 'published' AND to_tsvector('english', question || ' ' || answer) @@ to_tsquery('english', ${query})
      ORDER BY rank DESC
      LIMIT ${Math.min(limit, 5)}`,
  ]);
  return {
    articles: articles.map((a) => ({ slug: a.slug, title: fillFacts(a.title, f), answer: fillFacts(a.answer, f) })),
    faq: faq.map((x) => ({ id: x.id, question: fillFacts(x.question, f), answer: fillFacts(x.answer, f) })),
  };
}

export async function voteArticle(slug: string, helpful: boolean) {
  await db.helpArticle.updateMany({ where: { slug }, data: helpful ? { helpfulCount: { increment: 1 } } : { notHelpfulCount: { increment: 1 } } });
}

/** The active Terms and Privacy versions for the legal strip and the footer. */
export async function activeLegal() {
  await ensureHelpContent();
  return db.legalDocument.findMany({ where: { status: "active" }, select: { type: true, version: true, effectiveAt: true }, orderBy: { type: "desc" } });
}

/** Banners from the last 90 days for /status, newest first. */
export async function recentBanners() {
  return db.siteBanner.findMany({ where: { createdAt: { gt: new Date(Date.now() - 90 * 86_400_000) } }, orderBy: { startsAt: "desc" }, take: 30 });
}
