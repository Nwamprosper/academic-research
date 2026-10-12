import Link from "next/link";
import { CopyField } from "@/components/copy-field";
import { HelpHint } from "@/components/help/help-hint";
import { ArrowLeftIcon } from "@/components/icons";
import { Card } from "@/components/ui";
import { WithdrawSection } from "@/components/withdraw-section";
import { getPricing } from "@/lib/billing/config";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { BILLING_COPY } from "@/lib/copy/billing";
import { referralSummary } from "@/lib/referrals/service";
import { listUserWithdrawals, withdrawableKobo } from "@/lib/withdrawals/service";
import { requireUser } from "@/lib/session";

export const metadata = { title: BILLING_COPY.wallet.title };

const W = BILLING_COPY.wallet;

const backClass =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]";

const naira = (kobo: number) => formatMoney(kobo, "NGN");

function appUrl() {
  return (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
}

/** Referral code and link, commission statistics and wallet credit history. */
export default async function WalletPage() {
  const user = await requireUser();
  const [summary, pricing, withdrawable, withdrawals] = await Promise.all([
    referralSummary(user.id),
    getPricing(),
    withdrawableKobo(user.id),
    listUserWithdrawals(user.id),
  ]);
  const stats = [
    { label: W.balance, value: naira(summary.balanceKobo) },
    { label: W.pending, value: naira(summary.pendingKobo) },
    { label: W.credited, value: naira(summary.creditedKobo) },
    { label: W.signedUp, value: summary.signedUp.toLocaleString("en-GB") },
    { label: W.paid, value: summary.paid.toLocaleString("en-GB") },
  ];

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <Link href="/account" className={backClass}>
        <ArrowLeftIcon className="size-4" />
        {BILLING_COPY.page.back}
      </Link>
      <h1 className="mt-4 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
        {W.title}
        <HelpHint slug="share-referral-code" />
      </h1>
      <p className="mt-2 text-sm text-muted">{W.subtitle}</p>

      <Card className="mt-6 space-y-4">
        <CopyField id="referral-code" label={W.code} value={summary.code} copyLabel={W.copy} copiedLabel={W.copied} mono />
        <CopyField id="referral-link" label={W.link} value={`${appUrl()}/join/${summary.code}`} copyLabel={W.copy} copiedLabel={W.copied} />
        <p className="text-xs text-muted">{W.how(pricing.referralPct, pricing.refundWindowDays)}</p>
      </Card>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-line bg-surface px-4 py-3">
            <dt className="text-xs text-muted">{s.label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{s.value}</dd>
          </div>
        ))}
      </dl>

      <WithdrawSection
        availableKobo={withdrawable}
        minimumKobo={pricing.payoutMinimumKobo}
        hasOpenRequest={withdrawals.some((w) => w.status === "pending" || w.status === "approved")}
        withdrawals={withdrawals}
      />

      <section aria-labelledby="credit-history" className="mt-8">
        <h2 id="credit-history" className="text-base font-bold text-ink">
          {W.history}
        </h2>
        <Card className="mt-3 p-0">
          {summary.credits.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted">{W.historyEmpty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {summary.credits.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-ink">{W.reasons[c.reason] ?? c.reason}</span>
                    <span className="block text-xs text-muted">{formatTransactionTime(c.createdAt)}</span>
                  </span>
                  <span className={`shrink-0 font-semibold tabular-nums ${c.amountKobo < 0 ? "text-muted" : "text-ink"}`}>
                    {c.amountKobo > 0 ? "+" : ""}
                    {naira(c.amountKobo)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </div>
  );
}
