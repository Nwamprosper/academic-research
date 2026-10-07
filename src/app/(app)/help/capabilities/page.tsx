import { ArticleList, HelpPageHeader } from "@/components/help/article-list";
import { HELP_COPY } from "@/lib/copy/help";
import { fillFacts, loadHelpFacts } from "@/lib/help/facts";
import { listArticles } from "@/lib/help/service";

export const metadata = { title: HELP_COPY.capabilitiesPageTitle };

export default async function HelpCapabilitiesPage() {
  const [facts, articles] = await Promise.all([loadHelpFacts(), listArticles(["research", "writing", "corrections", "it-reports", "uploads", "export"])]);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <HelpPageHeader title={HELP_COPY.capabilitiesPageTitle} />
      <div className="space-y-6">
        {HELP_COPY.capabilities.map((c) => (
          <section key={c.id} className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-base font-bold text-ink">{c.title}</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink">
              {c.items.map((item) => (
                <li key={item}>{fillFacts(item, facts)}</li>
              ))}
            </ul>
          </section>
        ))}
        <section className="rounded-xl border border-line bg-sunken p-5">
          <h2 className="text-base font-bold text-ink">{HELP_COPY.notTitle}</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink">
            {HELP_COPY.not.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      </div>
      <h2 className="mb-4 mt-10 text-lg font-bold text-ink">{HELP_COPY.guidesTitle}</h2>
      <ArticleList articles={articles} />
    </div>
  );
}
