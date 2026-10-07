import Link from "next/link";
import { AdminFlash } from "@/components/admin/flash";
import { DataTable, ExportLink, FilterTabs, PageHeader, Pager, RangeTabs, StatCard } from "@/components/admin/kit";
import { Button, Input } from "@/components/ui";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/admin/access";
import { maskEmail } from "@/lib/admin/mask";
import { parseRange } from "@/lib/admin/range";
import { formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { db } from "@/lib/db";

const A = ADMIN_COPY;
const L = A.ledgerExplorer;
const REASONS = ["", "spend", "refund", "purchase", "topup", "grant", "reset", "expiry", "adjust"] as const;
const PAGE = 50;

type Params = { range?: string; reason?: string; user?: string; q?: string; page?: string; msg?: string; error?: string };

export default async function AdminLedgerPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const params = await searchParams;
  const range = parseRange(params.range);
  const reason = (REASONS as readonly string[]).includes(params.reason ?? "") ? (params.reason ?? "") : "";
  const page = Math.max(1, Number(params.page) || 1);
  const q = (params.q ?? "").trim();

  let userId = params.user?.trim() || "";
  if (!userId && q) {
    const user = await db.user.findFirst({ where: q.includes("@") ? { email: { equals: q, mode: "insensitive" } } : { id: q }, select: { id: true } });
    userId = user?.id ?? "__none__";
  }

  const where: Prisma.CoinLedgerWhereInput = { createdAt: { gte: range.from, lte: range.to } };
  if (reason) where.reason = reason;
  if (userId) where.userId = userId;

  const [rows, totals] = await Promise.all([
    db.coinLedger.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE + 1,
      select: { id: true, userId: true, action: true, reason: true, coins: true, note: true, referenceId: true, apiCostUsd: true, createdAt: true, user: { select: { email: true } } },
    }),
    db.coinLedger.groupBy({ by: ["reason"], where: { ...where, reason: undefined }, _sum: { coins: true }, _count: { _all: true } }),
  ]);
  const sum = (r: string) => totals.find((t) => t.reason === r)?._sum.coins ?? 0;
  const sold = sum("purchase") + sum("topup");
  const spent = -sum("spend") - sum("refund");
  const breakage = -sum("expiry");

  return (
    <div className="space-y-4">
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader
        title={A.nav.ledger}
        body={L.body}
        actions={
          <>
            <RangeTabs path="/admin/ledger" params={params} current={range.id} />
            <ExportLink href={`/api/admin/export/ledger?range=${range.id}`} />
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={L.sold} value={sold.toLocaleString("en-GB")} />
        <StatCard label={L.spent} value={spent.toLocaleString("en-GB")} />
        <StatCard label={L.granted} value={(sum("grant") + Math.max(0, sum("adjust"))).toLocaleString("en-GB")} hint={L.grantedHint} />
        <StatCard label={L.expired} value={breakage.toLocaleString("en-GB")} hint={L.expiredHint} />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs path="/admin/ledger" params={params} name="reason" current={reason} options={REASONS.map((r) => ({ id: r, label: L.reasons[r || "all"] }))} />
        <form method="get" className="flex gap-2">
          {params.range && <input type="hidden" name="range" value={params.range} />}
          {reason && <input type="hidden" name="reason" value={reason} />}
          <Input name="q" defaultValue={q || params.user} placeholder={A.ledger.search} aria-label={A.ledger.search} className="w-full sm:w-64" />
          <Button type="submit" variant="secondary">
            {A.ledger.find}
          </Button>
        </form>
      </div>
      <DataTable
        rows={rows.slice(0, PAGE)}
        rowKey={(r) => r.id}
        columns={[
          { label: L.cols.when, primary: true, cell: (r) => formatTransactionTime(r.createdAt.toISOString()) },
          {
            label: L.cols.account,
            cell: (r) => (
              <Link href={`/admin/users?open=${r.userId}`} className="hover:underline">
                {maskEmail(r.user.email) || r.userId}
              </Link>
            ),
          },
          { label: L.cols.action, cell: (r) => r.action },
          { label: L.cols.reason, cell: (r) => r.reason },
          { label: L.cols.coins, align: "right", cell: (r) => <span className={r.coins < 0 ? "text-muted" : "font-semibold text-ink"}>{`${r.coins > 0 ? "+" : ""}${r.coins.toLocaleString("en-GB")}`}</span> },
          { label: L.cols.cost, align: "right", hideOnMobile: true, cell: (r) => (r.apiCostUsd ? `$${Number(r.apiCostUsd).toFixed(4)}` : "–") },
          {
            label: L.cols.reference,
            hideOnMobile: true,
            cell: (r) =>
              r.referenceId ? (
                <Link href={`/admin/orders?open=${r.referenceId}`} className="font-mono text-xs hover:underline">
                  {r.referenceId.slice(-10)}
                </Link>
              ) : (
                <span className="text-xs text-muted">{r.note?.slice(0, 40) ?? "–"}</span>
              ),
          },
        ]}
      />
      <Pager path="/admin/ledger" params={params} page={page} hasNext={rows.length > PAGE} />
    </div>
  );
}
