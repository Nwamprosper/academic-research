import Link from "next/link";
import { AdminFlash } from "@/components/admin/flash";
import { FilterTabs, hrefWith, PageHeader, Panel, StatusPill } from "@/components/admin/kit";
import { Button } from "@/components/ui";
import { resolveAlertAction, runChecksAction, snoozeAlertAction } from "@/lib/actions/admin-alerts";
import { requireAdmin } from "@/lib/admin/access";
import { listAlerts } from "@/lib/admin/alerts";
import { formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";

const L = ADMIN_COPY.alerts;
const TABS = ["open", "snoozed", "resolved"] as const;
type Tab = (typeof TABS)[number];

const when = (d: Date) => formatTransactionTime(d.toISOString());

export default async function AdminAlertsPage({ searchParams }: { searchParams: Promise<{ tab?: string; msg?: string; error?: string }> }) {
  await requireAdmin();
  const params = await searchParams;
  const tab: Tab = TABS.includes(params.tab as Tab) ? (params.tab as Tab) : "open";
  const alerts = await listAlerts(tab);
  const self = hrefWith("/admin/alerts", params, {});

  return (
    <div>
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader
        title={L.title}
        body={L.body}
        actions={
          <form action={runChecksAction}>
            <input type="hidden" name="returnTo" value={self} />
            <Button type="submit" size="sm" variant="secondary">
              {L.runNow}
            </Button>
          </form>
        }
      />
      <div className="mb-4">
        <FilterTabs path="/admin/alerts" params={params} name="tab" current={tab === "open" ? "" : tab} options={TABS.map((t) => ({ id: t === "open" ? "" : t, label: L.tabs[t] }))} />
      </div>
      {alerts.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted">{L.empty}</p>
        </Panel>
      ) : (
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li key={a.id}>
              <Panel>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <StatusPill status={a.severity} label={L.severities[a.severity] ?? a.severity} />
                      {a.emailedAt && <span className="text-xs text-muted">{L.emailed}</span>}
                    </div>
                    <p className="text-sm font-semibold text-ink">{a.title}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {when(a.createdAt)}
                      {a.status === "snoozed" && a.snoozedUntil && ` · ${L.until(when(a.snoozedUntil))}`}
                      {a.status === "resolved" && a.resolvedAt && ` · ${L.resolvedBy(a.resolvedBy ?? "", when(a.resolvedAt))}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {L.links[a.type] && (
                      <Link href={L.links[a.type]} className="text-xs text-accent-ink hover:underline">
                        {L.open}
                      </Link>
                    )}
                    {a.status !== "resolved" && (
                      <>
                        <form action={snoozeAlertAction} className="flex items-center gap-1">
                          <input type="hidden" name="alertId" value={a.id} />
                          <input type="hidden" name="returnTo" value={self} />
                          <select name="hours" defaultValue="24" aria-label={L.snooze} className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink">
                            {[1, 4, 24, 72].map((h) => (
                              <option key={h} value={h}>
                                {L.snoozeFor(h)}
                              </option>
                            ))}
                          </select>
                          <Button type="submit" size="sm" variant="ghost">
                            {L.snooze}
                          </Button>
                        </form>
                        <form action={resolveAlertAction}>
                          <input type="hidden" name="alertId" value={a.id} />
                          <input type="hidden" name="returnTo" value={self} />
                          <Button type="submit" size="sm" variant="secondary">
                            {L.resolve}
                          </Button>
                        </form>
                      </>
                    )}
                  </div>
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
