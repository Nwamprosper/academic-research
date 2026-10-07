import { DataTable, ExportLink, PageHeader, Pager, RangeTabs } from "@/components/admin/kit";
import { Button, Input } from "@/components/ui";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/admin/access";
import { parseRange } from "@/lib/admin/range";
import { formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { db } from "@/lib/db";

const A = ADMIN_COPY;
const T = A.audit;
const PAGE = 50;

type Params = { range?: string; action?: string; target?: string; page?: string };

function brief(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = JSON.stringify(value);
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const params = await searchParams;
  const range = parseRange(params.range);
  const page = Math.max(1, Number(params.page) || 1);
  const action = (params.action ?? "").trim();
  const target = (params.target ?? "").trim();
  const where: Prisma.AdminAuditWhereInput = { createdAt: { gte: range.from, lte: range.to } };
  if (action) where.action = { startsWith: action };
  if (target) where.targetId = target;
  const rows = await db.adminAudit.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE + 1 });

  return (
    <div className="space-y-4">
      <PageHeader
        title={A.nav.audit}
        body={T.body}
        actions={
          <>
            <RangeTabs path="/admin/audit" params={params} current={range.id} />
            <ExportLink href={`/api/admin/export/audit?range=${range.id}`} />
          </>
        }
      />
      <form method="get" className="flex flex-wrap gap-2">
        {params.range && <input type="hidden" name="range" value={params.range} />}
        <Input name="action" defaultValue={action} placeholder={T.action} aria-label={T.action} className="w-full sm:w-56" />
        <Input name="target" defaultValue={target} placeholder={T.target} aria-label={T.target} className="w-full sm:w-56" />
        <Button type="submit" variant="secondary">
          {A.ledger.find}
        </Button>
      </form>
      <DataTable
        rows={rows.slice(0, PAGE)}
        rowKey={(r) => r.id}
        columns={[
          { label: T.cols.when, primary: true, cell: (r) => formatTransactionTime(r.createdAt.toISOString()) },
          { label: T.cols.admin, cell: (r) => r.adminEmail ?? r.adminId },
          { label: T.cols.action, cell: (r) => <span className="font-mono text-xs">{r.action}</span> },
          { label: T.cols.target, cell: (r) => <span className="font-mono text-xs">{r.targetType ? `${r.targetType}:${r.targetId ?? ""}` : "–"}</span> },
          {
            label: T.cols.change,
            hideOnMobile: true,
            cell: (r) => (
              <span className="block max-w-xs break-all font-mono text-[0.6875rem] text-muted">
                {brief(r.before)}
                {r.before != null && r.after != null ? " → " : ""}
                {brief(r.after)}
              </span>
            ),
          },
          { label: T.cols.reason, cell: (r) => r.reason ?? "–" },
        ]}
      />
      <Pager path="/admin/audit" params={params} page={page} hasNext={rows.length > PAGE} />
    </div>
  );
}
