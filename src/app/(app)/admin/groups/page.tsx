import { AdminFlash, type AdminSearchParams } from "@/components/admin/flash";
import { Badge, Button, Card } from "@/components/ui";
import { reviewGroupAction } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/admin/access";
import { flaggedGroups } from "@/lib/admin/service";
import { formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { BILLING_COPY, packageName } from "@/lib/copy/billing";

const G = ADMIN_COPY.groups;

export default async function AdminGroupsPage({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const [{ msg, error }, groups] = await Promise.all([searchParams, flaggedGroups()]);

  return (
    <section>
      <AdminFlash msg={msg} error={error} />
      <h2 className="text-lg font-bold text-ink">{G.title}</h2>
      <p className="mt-1 text-sm text-muted">{G.body}</p>
      {groups.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{G.empty}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {groups.map((g) => (
            <li key={g.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-base font-semibold text-ink">{g.code}</p>
                    <p className="text-xs text-muted">
                      {packageName(g.packageId)} · {g.paidCount} · {formatTransactionTime(g.createdAt)}
                    </p>
                    {g.flagReason && (
                      <p className="mt-1 text-xs text-muted">
                        {G.reason}: {g.flagReason}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <form action={reviewGroupAction}>
                      <input type="hidden" name="groupId" value={g.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <Button type="submit" size="sm">
                        {G.approve}
                      </Button>
                    </form>
                    <form action={reviewGroupAction}>
                      <input type="hidden" name="groupId" value={g.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <Button type="submit" size="sm" variant="secondary">
                        {G.reject}
                      </Button>
                    </form>
                  </div>
                </div>
                <p className="mt-3 text-xs font-semibold text-ink">{G.seats}</p>
                <ul className="mt-1 divide-y divide-line text-xs">
                  {g.seats.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-2 py-1.5">
                      <span className="text-ink">{s.email ?? "—"}</span>
                      <span className="text-muted">{s.phone ?? ""}</span>
                      <span className="text-muted">{BILLING_COPY.groups.seatStatuses[s.status] ?? s.status}</span>
                      {s.flags.map((f) => (
                        <Badge key={f} tone="paywall">
                          {f}
                        </Badge>
                      ))}
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
