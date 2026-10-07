import Link from "next/link";
import { DataTable, DetailList, PageHeader, Panel, StatusPill } from "@/components/admin/kit";
import { Button, Input } from "@/components/ui";
import { requireAdmin } from "@/lib/admin/access";
import { maskEmail } from "@/lib/admin/mask";
import { traceLookup } from "@/lib/admin/support";
import { formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";

const A = ADMIN_COPY;
const T = A.trace;

const when = (d: Date) => formatTransactionTime(d.toISOString());

export default async function AdminTracePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const admin = await requireAdmin({ permission: "trace" });
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const result = q ? await traceLookup(admin, q) : null;

  return (
    <div className="space-y-4">
      <PageHeader title={A.nav.trace} body={T.body} />
      <form method="get" className="flex gap-2">
        <Input name="q" defaultValue={q} placeholder={T.label} aria-label={T.label} className="w-full sm:w-96" />
        <Button type="submit">{T.find}</Button>
      </form>

      {q && !result?.user && <p className="text-sm text-muted">{T.notFound}</p>}

      {result?.user && (
        <>
          {result.codeMismatch && <p className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{T.mismatch}</p>}
          {result.exp && (
            <Panel title={T.export}>
              <DetailList
                items={[
                  [T.project, result.exp.project.title],
                  [T.task, result.exp.generation.task],
                  [T.format, result.exp.format.toUpperCase()],
                  [T.created, when(result.exp.createdAt)],
                ]}
              />
            </Panel>
          )}
          <Panel
            title={T.owner}
            actions={
              <Link href={`/admin/users?open=${result.user.id}`} className="text-xs text-accent-ink hover:underline">
                {A.support.openUser}
              </Link>
            }
          >
            <DetailList
              items={[
                [A.users.email, maskEmail(result.user.email) || result.user.id],
                [A.users.publicCode, <span key="pc" className="font-mono">{result.user.publicCode ?? "–"}</span>],
                [A.users.cols.plan, result.user.plan],
                [A.users.joined, when(result.user.createdAt)],
                ...(result.user.suspendedAt ? ([[T.suspended, when(result.user.suspendedAt)]] as [string, React.ReactNode][]) : []),
              ]}
            />
          </Panel>
          <Panel title={T.entitlements}>
            {result.entitlements.length === 0 ? (
              <p className="text-sm text-muted">–</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {result.entitlements.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3">
                    <span>
                      {e.type} · {e.packageId} · {when(e.createdAt)}
                    </span>
                    <StatusPill status={e.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={T.exports}>
            <DataTable
              rows={result.exports}
              rowKey={(r) => r.id}
              columns={[
                { label: T.project, primary: true, cell: (r) => r.project.title },
                { label: T.format, cell: (r) => r.format.toUpperCase() },
                { label: "ID", cell: (r) => <span className={`font-mono ${r.watermarkId === result.exp?.watermarkId ? "font-bold text-ink" : ""}`}>{r.watermarkId ?? "–"}</span> },
                { label: T.created, cell: (r) => when(r.createdAt) },
              ]}
            />
          </Panel>
        </>
      )}
    </div>
  );
}
