import Link from "next/link";
import { ArticleBody } from "@/components/help/article-body";
import { formatResetDate } from "@/lib/billing/format";
import { LEGAL_COPY } from "@/lib/copy/legal";
import { fillFacts, loadHelpFacts } from "@/lib/help/facts";
import { activeDocument } from "@/lib/legal/consent";
import { scheduledDocument } from "@/lib/legal/notice";

const L = LEGAL_COPY;

/**
 * The active Terms or Privacy Policy: version, effective date, plain summary, full text and change log,
 * preceded by any published version that is waiting for its effective date.
 */
export async function LegalPage({ type }: { type: "terms" | "privacy" }) {
  const [doc, upcoming, facts] = await Promise.all([
    activeDocument(type).catch(() => null),
    scheduledDocument(type).catch(() => null),
    loadHelpFacts().catch(() => ({})),
  ]);
  const title = L.titles[type];
  const other = type === "terms" ? "privacy" : "terms";

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <Link href="/" className="text-sm font-medium text-accent hover:underline">
        {L.backHome}
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
      {upcoming && (
        <section id="upcoming" className="mt-6 scroll-mt-6 rounded-2xl border border-accent/30 bg-accent-soft px-5 py-4">
          <h2 className="text-sm font-bold text-accent-ink">{L.upcoming.title(upcoming.version, formatResetDate(upcoming.effectiveAt.toISOString()))}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink">{L.upcoming.body}</p>
          <p className="mt-3 text-sm leading-relaxed text-ink">{fillFacts(upcoming.summary, facts)}</p>
          {upcoming.changeLog.trim() && <p className="mt-2 whitespace-pre-line text-sm text-muted">{upcoming.changeLog}</p>}
          <details className="group mt-3">
            <summary className="cursor-pointer text-sm font-semibold text-accent-ink hover:underline">
              <span className="group-open:hidden">{L.upcoming.read}</span>
              <span className="hidden group-open:inline">{L.upcoming.hide}</span>
            </summary>
            <div className="mt-3 rounded-xl bg-surface px-4 py-3">
              <ArticleBody markdown={fillFacts(upcoming.body, facts)} />
            </div>
          </details>
        </section>
      )}
      {!doc ? (
        <p className="mt-4 text-sm text-muted">{L.unavailable}</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>{L.version(doc.version, formatResetDate(doc.effectiveAt.toISOString()))}</span>
            <span className="rounded-full bg-tone-amber-soft px-2.5 py-0.5 text-xs font-semibold text-tone-amber">{L.review}</span>
          </div>
          <p className="mt-2 text-xs text-faint">{L.reviewNote}</p>
          <section className="mt-6 rounded-2xl border border-line bg-sunken px-5 py-4">
            <h2 className="text-sm font-bold text-ink">{L.summaryTitle}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink">{fillFacts(doc.summary, facts)}</p>
          </section>
          <div className="mt-4">
            <ArticleBody markdown={fillFacts(doc.body, facts)} anchors />
          </div>
          {doc.changeLog.trim() && (
            <section className="mt-10 border-t border-line pt-5">
              <h2 className="text-sm font-bold text-ink">{L.changeLog}</h2>
              <p className="mt-1.5 whitespace-pre-line text-sm text-muted">{doc.changeLog}</p>
            </section>
          )}
        </>
      )}
      <Link href={`/${other}`} className="mt-8 inline-block text-sm font-medium text-accent hover:underline">
        {L.other[type]}
      </Link>
    </main>
  );
}
