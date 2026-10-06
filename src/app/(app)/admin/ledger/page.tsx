import { AdminFlash, type AdminSearchParams } from "@/components/admin/flash";
import { Button, Card, Input } from "@/components/ui";
import { refundOrderAction } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/admin/access";
import { ledgerFor } from "@/lib/admin/service";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";

const L = ADMIN_COPY.ledger;

export default async function AdminLedgerPage({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const { msg, error, q = "" } = await searchParams;
  const found = q ? await ledgerFor(q) : null;

  return (
    <section>
      <AdminFlash msg={msg} error={error} />
      <h2 className="text-lg font-bold text-ink">{L.title}</h2>
      <form method="get" className="mt-3 flex gap-2">
        <Input name="q" defaultValue={q} placeholder={L.search} aria-label={L.search} className="max-w-md" />
        <Button type="submit" variant="secondary">
          {L.find}
        </Button>
      </form>

      {q && !found && <p className="mt-4 text-sm text-muted">{L.notFound}</p>}

      {found && (
        <div className="mt-6 space-y-6">
          <Card>
            <p className="text-sm font-semibold text-ink">
              {found.user.email ?? found.user.id} · {found.user.plan}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted">{L.balance}</dt>
                <dd className="font-semibold tabular-nums">{found.wallet.balance.toLocaleString("en-GB")}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{L.month}</dt>
                <dd className="font-semibold tabular-nums">{found.wallet.monthBalance.toLocaleString("en-GB")}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{L.spent}</dt>
                <dd className="font-semibold tabular-nums">{found.wallet.spentTotal.toLocaleString("en-GB")}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{L.credit}</dt>
                <dd className="font-semibold tabular-nums">{formatMoney(found.creditKobo, "NGN")}</dd>
              </div>
            </dl>
          </Card>

          <div>
            <h3 className="text-base font-bold text-ink">{L.orders}</h3>
            {found.orders.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{L.noOrders}</p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
                {found.orders.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">
                        {o.kind} · {formatMoney(o.totalMinor, o.currency)} · {o.coins.toLocaleString("en-GB")} · {o.status}
                      </span>
                      <span className="block font-mono text-xs text-muted">
                        {o.id} · {o.processor} · {formatTransactionTime(o.createdAt)}
                      </span>
                    </span>
                    {o.status === "paid" && (
                      <form action={refundOrderAction} className="flex gap-2">
                        <input type="hidden" name="orderId" value={o.id} />
                        <input type="hidden" name="q" value={q} />
                        <Input name="note" placeholder={L.refundNote} aria-label={L.refundNote} maxLength={80} required className="h-8 w-40 text-xs" />
                        <Button type="submit" size="sm" variant="danger">
                          {L.refund}
                        </Button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="text-base font-bold text-ink">{L.movements}</h3>
            {found.ledger.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{L.noMovements}</p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface text-xs">
                {found.ledger.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <span className="min-w-0 truncate">
                      <span className="font-medium text-ink">{r.action}</span>
                      <span className="text-muted">
                        {" "}
                        · {r.reason} · {formatTransactionTime(r.createdAt)}
                        {r.note ? ` · ${r.note}` : ""}
                      </span>
                    </span>
                    <span className={`shrink-0 font-semibold tabular-nums ${r.coins < 0 ? "text-muted" : "text-ink"}`}>
                      {r.coins > 0 ? "+" : ""}
                      {r.coins.toLocaleString("en-GB")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
