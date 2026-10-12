import Link from "next/link";
import { WITHDRAW_COPY } from "@/lib/copy/withdrawals";
import { listUserWithdrawals, withdrawableKobo, type UserWithdrawal } from "@/lib/withdrawals/service";
import { WithdrawSection } from "./withdraw-section";

/**
 * Loads the withdrawal data for the referrals page. If that fails (for example the table is not migrated yet),
 * only this section shows "unavailable" with a retry link; the rest of the page keeps loading.
 */
export async function WithdrawPanel({ userId, minimumKobo }: { userId: string; minimumKobo: number }) {
  let data: { available: number; withdrawals: UserWithdrawal[] } | null = null;
  try {
    const [available, withdrawals] = await Promise.all([withdrawableKobo(userId), listUserWithdrawals(userId)]);
    data = { available, withdrawals };
  } catch (error) {
    console.error(JSON.stringify({ event: "withdrawal.panel_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  }

  if (data) {
    return (
      <WithdrawSection
        availableKobo={data.available}
        minimumKobo={minimumKobo}
        hasOpenRequest={data.withdrawals.some((w) => w.status === "pending" || w.status === "approved")}
        withdrawals={data.withdrawals}
      />
    );
  }
  return (
    <section id="withdraw" aria-labelledby="withdraw-title" className="mt-8">
      <h2 id="withdraw-title" className="text-base font-bold text-ink">
        {WITHDRAW_COPY.title}
      </h2>
      <p role="status" className="mt-3 text-sm text-muted">
        {WITHDRAW_COPY.unavailable}{" "}
        <Link href="/account/wallet" prefetch={false} className="font-medium text-accent underline">
          {WITHDRAW_COPY.retry}
        </Link>
      </p>
    </section>
  );
}
