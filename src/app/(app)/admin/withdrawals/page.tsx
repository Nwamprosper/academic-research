import { ConfirmForm } from "@/components/admin/confirm-form";
import { AdminFlash } from "@/components/admin/flash";
import { DataTable, hrefWith, PageHeader, Panel, StatCard } from "@/components/admin/kit";
import { Input } from "@/components/ui";
import { approveWithdrawalAction, markWithdrawalPaidAction, rejectWithdrawalAction } from "@/lib/actions/admin-withdrawals";
import { requireAdmin } from "@/lib/admin/access";
import { maskEmail } from "@/lib/admin/mask";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { WITHDRAW_COPY } from "@/lib/copy/withdrawals";
import { db } from "@/lib/db";
import { maskAccountNumber } from "@/lib/withdrawals/banks";
import { revealWithdrawalAccount } from "@/lib/withdrawals/service";

const W = WITHDRAW_COPY;
const A = W.admin;
const naira = (kobo: number) => formatMoney(kobo, "NGN");

type Params = { id?: string; msg?: string; error?: string };

const select = {
  id: true,
  amountKobo: true,
  status: true,
  bankName: true,
  accountLast4: true,
  requestedAt: true,
  paidAt: true,
  rejectReason: true,
  payoutReference: true,
  user: { select: { email: true } },
} as const;
type Row = Awaited<ReturnType<typeof load>>["open"][number];

async function load() {
  const [open, done] = await Promise.all([
    db.withdrawal.findMany({ where: { status: { in: ["pending", "approved"] } }, orderBy: { requestedAt: "asc" }, take: 200, select }),
    db.withdrawal.findMany({ where: { status: { in: ["paid", "rejected"] } }, orderBy: { requestedAt: "desc" }, take: 50, select }),
  ]);
  return { open, done };
}

/** Withdrawal queue. Pay outside the app, then mark paid; the app never sends money. Needs the money permission. */
export default async function AdminWithdrawalsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const admin = await requireAdmin({ permission: "money" });
  const params = await searchParams;
  const { open, done } = await load();
  // Opening a request's details shows the full account number, and that view is written to the audit log.
  const detail = params.id ? await revealWithdrawalAccount(admin, params.id) : null;

  const hidden = (id: string) => (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="returnTo" value="/admin/withdrawals" />
    </>
  );

  const actions = (r: Row) => (
    <div className="flex flex-wrap items-center gap-2">
      {r.status === "pending" && (
        <ConfirmForm action={approveWithdrawalAction} label={A.approve} reason={false} summary={A.approveSummary(naira(r.amountKobo))}>
          {hidden(r.id)}
        </ConfirmForm>
      )}
      <ConfirmForm action={markWithdrawalPaidAction} label={A.paid} reason={false} variant="primary" summary={A.paidSummary(naira(r.amountKobo))}>
        {hidden(r.id)}
        <Input name="reference" placeholder={A.reference} maxLength={80} className="mb-2 h-8 w-48 text-xs" aria-label={A.reference} />
      </ConfirmForm>
      <ConfirmForm action={rejectWithdrawalAction} label={A.reject} variant="danger" summary={A.rejectSummary(naira(r.amountKobo))}>
        {hidden(r.id)}
      </ConfirmForm>
    </div>
  );

  const columns = (withActions: boolean) => [
    { label: A.requested, primary: true, cell: (r: Row) => formatTransactionTime(r.requestedAt.toISOString()) },
    { label: A.user, cell: (r: Row) => maskEmail(r.user.email ?? "") },
    { label: A.amount, align: "right" as const, cell: (r: Row) => naira(r.amountKobo) },
    { label: A.bank, cell: (r: Row) => `${r.bankName} ${maskAccountNumber(r.accountLast4)}` },
    { label: A.status, cell: (r: Row) => W.status[r.status] ?? r.status },
    withActions
      ? { label: "", cell: actions }
      : { label: A.details, cell: (r: Row) => (r.status === "paid" ? [r.paidAt ? formatTransactionTime(r.paidAt.toISOString()) : "", r.payoutReference].filter(Boolean).join(" · ") : r.rejectReason ?? "") },
  ];

  return (
    <div className="space-y-4">
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader title={A.nav} body={A.body} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label={W.status.pending} value={open.filter((r) => r.status === "pending").length.toLocaleString("en-GB")} />
        <StatCard label={W.status.approved} value={open.filter((r) => r.status === "approved").length.toLocaleString("en-GB")} />
        <StatCard label={A.queue} value={naira(open.reduce((s, r) => s + r.amountKobo, 0))} />
      </div>

      {detail && (
        <Panel title={A.detailsTitle}>
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted">{A.bank}</dt>
              <dd className="font-medium text-ink">{detail.bankName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{A.account}</dt>
              <dd className="font-mono font-medium text-ink">{detail.accountNumber}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{A.name}</dt>
              <dd className="font-medium text-ink">{detail.accountName}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted">{A.detailsNote}</p>
        </Panel>
      )}

      <Panel title={A.queue}>
        <DataTable rows={open} columns={columns(true)} rowKey={(r) => r.id} rowHref={(r) => hrefWith("/admin/withdrawals", params, { id: r.id })} empty={A.empty} />
      </Panel>
      <Panel title={A.done}>
        <DataTable rows={done} columns={columns(false)} rowKey={(r) => r.id} empty={A.empty} />
      </Panel>
    </div>
  );
}
