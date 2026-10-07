import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleBody } from "@/components/help/article-body";
import { Button } from "@/components/ui";
import { voteArticleAction } from "@/lib/actions/help";
import { formatResetDate } from "@/lib/billing/format";
import { HELP_COPY } from "@/lib/copy/help";
import { HELP_CATEGORIES } from "@/lib/help/articles";
import { getArticle } from "@/lib/help/service";

const H = HELP_COPY;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const article = await getArticle((await params).slug).catch(() => null);
  return { title: article?.title ?? H.title };
}

export default async function HelpArticlePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ voted?: string }> }) {
  const [{ slug }, { voted }] = await Promise.all([params, searchParams]);
  const article = await getArticle(slug);
  if (!article) notFound();
  const category = HELP_CATEGORIES.find((c) => c.id === article.category);

  return (
    <article className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <nav className="flex flex-wrap gap-1 text-sm text-muted">
        <Link href="/help" className="font-medium text-accent-ink hover:underline">
          {H.back}
        </Link>
        {category && (
          <>
            <span aria-hidden>/</span>
            <Link href={`/help/guides#${category.id}`} className="hover:underline">
              {category.title}
            </Link>
          </>
        )}
      </nav>
      <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">{article.title}</h1>
      <p className="mt-3 rounded-xl bg-accent-soft px-4 py-3 text-sm font-medium text-accent-ink">{article.answer}</p>
      <ArticleBody markdown={article.body} />

      <div className="mt-8 rounded-xl border border-line bg-surface p-4">
        {voted ? (
          <p className="text-sm text-muted">{H.thanks}</p>
        ) : (
          <form action={voteArticleAction} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="slug" value={article.slug} />
            <span className="text-sm font-semibold text-ink">{H.helpful}</span>
            <Button type="submit" name="helpful" value="yes" size="sm" variant="secondary">
              {H.yes}
            </Button>
            <Button type="submit" name="helpful" value="no" size="sm" variant="secondary">
              {H.no}
            </Button>
          </form>
        )}
      </div>

      {article.related.length > 0 && (
        <section className="mt-8">
          <h2 className="text-base font-bold text-ink">{H.related}</h2>
          <ul className="mt-2 space-y-1.5">
            {article.related.map((r) => (
              <li key={r.slug}>
                <Link href={`/help/guides/${r.slug}`} className="text-sm text-accent-ink hover:underline">
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-8 text-xs text-faint">{H.updated(formatResetDate(article.updatedAt.toISOString()))}</p>
    </article>
  );
}
