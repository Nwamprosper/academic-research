"use client";

import { useActionState, useState } from "react";
import { requestWithdrawalAction } from "@/lib/actions/withdrawals";
import { initialFormState } from "@/lib/actions/state";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { WITHDRAW_COPY } from "@/lib/copy/withdrawals";
import { BANKS, maskAccountNumber } from "@/lib/withdrawals/banks";
import type { UserWithdrawal } from "@/lib/withdrawals/service";
import { Loader } from "./loader";
import { Badge, Button, Card, FormMessage, Input, Label } from "./ui";

const W = WITHDRAW_COPY;
const naira = (kobo: number) => formatMoney(kobo, "NGN");
const TONE = { pending: "paywall", approved: "accent", paid: "oa", rejected: "neutral" } as const;

function statusLine(w: UserWithdrawal): string {
  if (w.status === "paid") return W.statusLine.paid(w.paidAt ? formatTransactionTime(w.paidAt) : "", w.payoutReference);
  if (w.status === "rejected") return W.statusLine.rejected(w.rejectReason);
  return W.statusLine[w.status];
}

/** Withdraw button and form, the current request's status and the history list. Account numbers appear masked. */
export function WithdrawSection({ availableKobo, minimumKobo, hasOpenRequest, withdrawals }: { availableKobo: number; minimumKobo: number; hasOpenRequest: boolean; withdrawals: UserWithdrawal[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(requestWithdrawalAction, initialFormState);
  // One key per opened form: a double click or a retry after a slow reply creates a single request.
  const [key, setKey] = useState("");
  const [amount, setAmount] = useState("");
  const canAsk = !hasOpenRequest && availableKobo >= minimumKobo;

  function toggle() {
    if (!open) setKey(crypto.randomUUID());
    setOpen(!open);
  }

  return (
    <section id="withdraw" aria-labelledby="withdraw-title" className="mt-8">
      <h2 id="withdraw-title" className="text-base font-bold text-ink">
        {W.title}
      </h2>
      <Card className="mt-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-muted">{W.available}</p>
            <p className="text-xl font-semibold tabular-nums text-ink">{naira(availableKobo)}</p>
          </div>
          <Button type="button" size="lg" onClick={toggle} disabled={!canAsk} aria-expanded={open}>
            {W.button}
          </Button>
        </div>
        <p className="text-xs text-muted">{W.minimum(naira(minimumKobo))} {W.pendingNote}</p>
        {hasOpenRequest && <p className="text-sm text-muted">{W.openBlocked}</p>}

        {open && canAsk && !state.message && (
          <form action={action} className="space-y-3 border-t border-line pt-3">
            <input type="hidden" name="key" value={key} />
            <div>
              <Label htmlFor="wd-bank">{W.form.bank}</Label>
              <select id="wd-bank" name="bank" required defaultValue="" className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink">
                <option value="" disabled>
                  {W.form.bankPlaceholder}
                </option>
                {BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="wd-number">{W.form.accountNumber}</Label>
              <Input id="wd-number" name="accountNumber" required inputMode="numeric" pattern="[0-9]{10}" maxLength={10} autoComplete="off" className="h-11" />
            </div>
            <div>
              <Label htmlFor="wd-name">{W.form.accountName}</Label>
              <Input id="wd-name" name="accountName" required minLength={3} maxLength={80} autoComplete="off" className="h-11" />
            </div>
            <div>
              <Label htmlFor="wd-amount">{W.form.amount}</Label>
              <div className="flex gap-2">
                <Input id="wd-amount" name="amount" required inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11" />
                <Button type="button" variant="secondary" size="lg" onClick={() => setAmount((availableKobo / 100).toFixed(2))} disabled={pending}>
                  {W.form.all}
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted">{W.form.note}</p>
            <FormMessage error={state.error} />
            <div className="flex gap-2">
              <Button type="submit" size="lg" disabled={pending || !key}>
                {pending ? <Loader silent /> : W.form.submit}
              </Button>
              <Button type="button" variant="ghost" size="lg" onClick={() => setOpen(false)} disabled={pending}>
                {W.form.cancel}
              </Button>
            </div>
          </form>
        )}
        <FormMessage message={state.message} />
      </Card>

      <h3 className="mt-6 text-sm font-semibold text-ink">{W.history}</h3>
      <Card className="mt-2 p-0">
        {withdrawals.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted">{W.historyEmpty}</p>
        ) : (
          <ul className="divide-y divide-line">
            {withdrawals.map((w) => (
              <li key={w.id} className="px-5 py-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold tabular-nums text-ink">{naira(w.amountKobo)}</span>
                  <Badge tone={TONE[w.status]}>{W.status[w.status]}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {formatTransactionTime(w.requestedAt)} · {w.bankName} {maskAccountNumber(w.accountLast4)}
                </p>
                <p className="mt-1 text-xs text-muted">{statusLine(w)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
