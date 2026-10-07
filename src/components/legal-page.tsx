import Link from "next/link";
import { ArticleBody } from "@/components/help/article-body";
import { formatResetDate } from "@/lib/billing/format";
import { LEGAL_COPY } from "@/lib/copy/legal";
import { fillFacts, loadHelpFacts } from "@/lib/help/facts";
import { activeDocument } from "@/lib/legal/consent";

const L = LEGAL_COPY;

/** The active Terms or Privacy Policy: version, effective date, plain summary, full text and change log. */
export async function LegalPage({ type }: { type: "terms" | "privacy" }) {
  const [doc, facts] = await Promise.all([activeDocument(type).catch(() => null), loadHelpFacts().catch(() => ({}))]);
  const title = L.titles[type];
  const other = type === "terms" ? "privacy" : "terms";

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <Link href="/" className="text-sm font-medium text-accent hover:underline">
        {L.backHome}
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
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
