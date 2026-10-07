import { SiteBanner } from "@/components/site-banner";
import { getActiveBanner } from "@/lib/banner";
import { formatTransactionTime } from "@/lib/billing/format";
import { HELP_COPY } from "@/lib/copy/help";
import { recentBanners } from "@/lib/help/service";

export const metadata = { title: HELP_COPY.statusPage.title };

const S = HELP_COPY.statusPage;
const when = (d: Date) => formatTransactionTime(d.toISOString());

export default async function StatusPage() {
  const [banner, history] = await Promise.all([getActiveBanner(), recentBanners()]);
  const past = history.filter((b) => b.id !== banner?.id);
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink">{S.title}</h1>
      <div className="mt-4">
        {banner ? (
          <div className="overflow-hidden rounded-xl">
            <SiteBanner banner={banner} />
          </div>
        ) : (
          <p className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink">
            <span className="size-2.5 rounded-full bg-oa" aria-hidden />
            {S.ok}
          </p>
        )}
      </div>
      <h2 className="mt-8 text-base font-bold text-ink">{S.history}</h2>
      {past.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{S.none}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
          {past.map((b) => (
            <li key={b.id} className="px-4 py-3">
              <p className="text-sm text-ink">{b.message}</p>
              <p className="text-xs text-muted">
                {S.started(when(b.startsAt))}
                {b.endsAt && ` · ${S.ended(when(b.endsAt))}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
