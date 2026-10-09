import { QUALITY_COPY } from "@/lib/copy/quality";
import type { QualityReport } from "@/lib/quality/types";
import { AccuracyReport } from "./accuracy-report";

const P = QUALITY_COPY.panel;

/**
 * Priority tier: the "Please confirm" list from the extra verification pass, the sentences strict mode left out,
 * and a reminder to review the work against its sources before submitting it.
 */
export function QualityPanel({ quality, outputId }: { quality: QualityReport; outputId: string }) {
  return (
    <section aria-labelledby="quality-title" className="mt-6 rounded-2xl border border-line bg-surface p-4 text-sm">
      <h2 id="quality-title" className="font-semibold text-ink">
        {P.title}
      </h2>
      <p className="mt-1 text-xs text-muted">{quality.confirm.length ? P.intro : P.none}</p>
      {quality.confirm.length > 0 && (
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink">
          {quality.confirm.map((item, i) => (
            <li key={`${item.kind}-${i}`}>{item.text}</li>
          ))}
        </ul>
      )}
      {quality.removed.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium text-ink">
            {P.removedTitle} ({quality.removedCount})
          </summary>
          <p className="mt-1 text-xs text-muted">{P.removedHint}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
            {quality.removed.map((sentence, i) => (
              <li key={i}>{sentence}</li>
            ))}
          </ul>
        </details>
      )}
      <p className="mt-3 rounded-lg bg-sunken px-3 py-2 text-xs text-ink">{P.reminder}</p>
      <div className="mt-3">
        <AccuracyReport outputId={outputId} />
      </div>
    </section>
  );
}
