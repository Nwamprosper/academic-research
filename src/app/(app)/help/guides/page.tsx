import { ArticleList, HelpPageHeader } from "@/components/help/article-list";
import { HelpSearch } from "@/components/help/help-search";
import { HELP_COPY } from "@/lib/copy/help";
import { listArticles, publishedFaq } from "@/lib/help/service";

export const metadata = { title: HELP_COPY.guidesTitle };

export default async function HelpGuidesPage() {
  const [articles, faq] = await Promise.all([listArticles(), publishedFaq()]);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <HelpPageHeader title={HELP_COPY.guidesTitle} body={HELP_COPY.guidesBody} />
      <div className="mb-8">
        <HelpSearch />
      </div>
      <ArticleList articles={articles} />
      <section id="faq" className="mt-10">
        <h2 className="text-base font-bold text-ink">{HELP_COPY.faqTitle}</h2>
        <div className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
          {faq.map((x) => (
            <details key={x.id} className="group px-4 py-3">
              <summary className="cursor-pointer list-none text-sm font-semibold text-ink">{x.question}</summary>
              <p className="mt-2 text-sm text-muted">{x.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
