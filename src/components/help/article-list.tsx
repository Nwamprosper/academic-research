import Link from "next/link";
import { HELP_CATEGORIES } from "@/lib/help/articles";

type Row = { slug: string; category: string; title: string; answer: string };

/** Guides grouped under their topic headings, in Help Centre order. */
export function ArticleList({ articles }: { articles: Row[] }) {
  const groups = HELP_CATEGORIES.map((c) => ({ ...c, rows: articles.filter((a) => a.category === c.id) })).filter((g) => g.rows.length);
  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g.id} id={g.id}>
          <h2 className="text-base font-bold text-ink">{g.title}</h2>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
            {g.rows.map((a) => (
              <li key={a.slug}>
                <Link href={`/help/guides/${a.slug}`} className="block px-4 py-3 hover:bg-sunken">
                  <span className="block text-sm font-semibold text-ink">{a.title}</span>
                  <span className="block text-xs text-muted">{a.answer}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function HelpPageHeader({ title, body }: { title: string; body?: string }) {
  return (
    <div className="mb-6">
      <Link href="/help" className="text-sm font-medium text-accent-ink hover:underline">
        Help Centre
      </Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">{title}</h1>
      {body && <p className="mt-1 text-sm text-muted">{body}</p>}
    </div>
  );
}
