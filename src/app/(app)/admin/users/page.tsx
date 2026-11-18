import Link from "next/link";
import { ConfirmForm } from "@/components/admin/confirm-form";
import { AdminFlash } from "@/components/admin/flash";
import { DataTable, DetailList, Drawer, ExportLink, FilterTabs, hrefWith, PageHeader, Pager, Panel, StatusPill } from "@/components/admin/kit";
import { Button, Input } from "@/components/ui";
import { createTestAccountAction, eraseUserAction, goodwillAction, resendVerificationAdminAction, resetSessionsAction, restoreAction, revealAction, suspendAction } from "@/lib/actions/admin-users";
import { requireAdmin } from "@/lib/admin/access";
import { maskPhone } from "@/lib/admin/mask";
import { can } from "@/lib/admin/permissions";
import { ERASED_EMAIL_DOMAIN, listUsers, revealToken, userDetail, type UserFilter } from "@/lib/admin/users";
import { getPricing } from "@/lib/billing/config";
import { formatBytes, formatMoney, formatResetDate, formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";

const A = ADMIN_COPY;
const U = A.users;
const FILTERS: UserFilter[] = ["", "paid", "free", "suspended", "unverified", "intl"];

type Params = { q?: string; filter?: string; page?: string; open?: string; reveal?: string; msg?: string; error?: string };

const when = (d: Date | null | undefined) => (d ? formatTransactionTime(d.toISOString()) : "–");

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const filter = (FILTERS.includes(params.filter as UserFilter) ? params.filter : "") as UserFilter;
  const page = Math.max(1, Number(params.page) || 1);
  const [{ rows, hasNext }, detail, rules] = await Promise.all([
    listUsers({ q, filter, page }),
    params.open ? userDetail(params.open) : null,
    getPricing(),
  ]);
  const revealed = Boolean(detail && params.reveal && params.reveal === revealToken(admin.id, detail.id));
  const self = hrefWith("/admin/users", params, {});
  const closeHref = hrefWith("/admin/users", params, { open: null, reveal: null });

  return (
    <div>
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader title={A.nav.users} body={U.body} actions={<ExportLink href="/api/admin/export/users?range=90d" />} />
      {can(admin.role, "users") && (
        <div className="mb-4">
          <ConfirmForm action={createTestAccountAction} label={U.testAccount} summary={U.testAccountSummary}>
            <input type="hidden" name="returnTo" value="/admin/users" />
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Input name="email" type="email" required placeholder={U.testEmail} aria-label={U.testEmail} className="h-8 w-56 text-xs" />
              <Input name="name" required placeholder={U.testName} aria-label={U.testName} className="h-8 w-40 text-xs" />
              <Input name="password" type="password" minLength={10} required autoComplete="new-password" placeholder={U.testPassword} aria-label={U.testPassword} className="h-8 w-56 text-xs" />
            </div>
          </ConfirmForm>
        </div>
      )}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs path="/admin/users" params={params} name="filter" current={filter} options={FILTERS.map((f) => ({ id: f, label: U.filters[f || "all"] }))} />
        <form method="get" className="flex gap-2">
          {filter && <input type="hidden" name="filter" value={filter} />}
          <Input name="q" defaultValue={q} placeholder={A.ledger.search} aria-label={A.ledger.search} className="w-full sm:w-64" />
          <Button type="submit" variant="secondary">
            {A.ledger.find}
          </Button>
        </form>
      </div>

      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={(r) => hrefWith("/admin/users", params, { open: r.id, reveal: null })}
        columns={[
          { label: U.cols.account, primary: true, cell: (r) => (r.name ? `${r.name} · ${r.email ?? r.id}` : (r.email ?? r.id)) },
          { label: U.cols.plan, cell: (r) => <StatusPill status={r.suspendedAt ? "suspended" : r.plan === "paid" ? "paid" : "free"} label={r.suspendedAt ? U.filters.suspended : r.plan === "paid" ? U.filters.paid : U.filters.free} /> },
          { label: U.cols.coins, align: "right", cell: (r) => ((r.wallet?.balance ?? 0) + (r.wallet?.monthBalance ?? 0)).toLocaleString("en-GB") },
          { label: U.cols.spent, align: "right", hideOnMobile: true, cell: (r) => (r.wallet?.spentTotal ?? 0).toLocaleString("en-GB") },
          { label: U.cols.orders, align: "right", cell: (r) => r._count.orders },
          { label: U.cols.joined, cell: (r) => when(r.createdAt) },
          { label: U.cols.seen, hideOnMobile: true, cell: (r) => when(r.lastSeenAt) },
        ]}
      />
      <Pager path="/admin/users" params={params} page={page} hasNext={hasNext} />

      {detail && (
        <Drawer title={detail.email ?? detail.id} closeHref={closeHref}>
          {detail.suspendedAt && (
            <p className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{U.suspendedSince(formatResetDate(detail.suspendedAt.toISOString()), detail.suspendReason)}</p>
          )}
          <Panel
            title={U.details}
            actions={
              !revealed && can(admin.role, "unmask") ? (
                <form action={revealAction}>
                  <input type="hidden" name="userId" value={detail.id} />
                  <Button type="submit" size="sm" variant="ghost">
                    {A.unmask}
                  </Button>
                </form>
              ) : undefined
            }
          >
            <DetailList
              items={[
                [U.name, detail.name ?? "–"],
                [U.email, detail.email ?? "–"],
                [U.phone, detail.phone ? (revealed ? detail.phone : maskPhone(detail.phone)) : "–"],
                [U.verified, detail.emailVerified && !detail.reverifyRequiredAt ? U.yes : U.no],
                [U.cols.plan, `${detail.plan}${detail.planRenewsAt ? ` · ${detail.planStatus} until ${formatResetDate(detail.planRenewsAt.toISOString())}` : ""}`],
                [U.region, detail.region ?? "–"],
                [U.signIn, [...(detail.accounts.map((a) => a.provider) ?? []), "email"].join(", ")],
                [U.publicCode, <span key="pc" className="font-mono">{detail.publicCode ?? "–"}</span>],
                [U.referralCode, <span key="rc" className="font-mono">{detail.referralCode ?? "–"}</span>],
                [U.joined, when(detail.createdAt)],
                [U.lastSeen, when(detail.lastSeenAt)],
                [U.storage, formatBytes(detail.storageBytesUsed)],
                [U.projects, detail._count.projects],
                [U.exports, detail._count.exports],
                [U.referrals, detail.referralsMade.length],
                [U.credit, formatMoney(detail.creditKobo, "NGN")],
              ]}
            />
          </Panel>

          <Panel title={U.coins}>
            <DetailList
              items={[
                [U.balance, (detail.wallet?.balance ?? 0).toLocaleString("en-GB")],
                [U.month, (detail.wallet?.monthBalance ?? 0).toLocaleString("en-GB")],
                [U.spent, (detail.wallet?.spentTotal ?? 0).toLocaleString("en-GB")],
              ]}
            />
          </Panel>

          <Panel title={U.actions}>
            <div className="flex flex-wrap gap-2">
              {can(admin.role, "money") && (
                <ConfirmForm action={goodwillAction} label={U.goodwill} summary={U.goodwillSummary(rules.goodwillLimitCoins)}>
                  <input type="hidden" name="userId" value={detail.id} />
                  <input type="hidden" name="returnTo" value={self} />
                  <div className="mb-2 flex items-center gap-2">
                    <Input name="coins" type="number" min={1} max={100000} required placeholder={U.goodwillCoins} aria-label={U.goodwillCoins} className="h-8 w-28 text-xs" />
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      <input type="checkbox" name="confirmLarge" />
                      {U.confirmLarge}
                    </label>
                  </div>
                </ConfirmForm>
              )}
              <ConfirmForm action={resetSessionsAction} label={U.resetSessions} summary={U.resetSummary}>
                <input type="hidden" name="userId" value={detail.id} />
                <input type="hidden" name="returnTo" value={self} />
              </ConfirmForm>
              {(!detail.emailVerified || detail.reverifyRequiredAt) && (
                <form action={resendVerificationAdminAction}>
                  <input type="hidden" name="userId" value={detail.id} />
                  <input type="hidden" name="returnTo" value={self} />
                  <Button type="submit" size="sm" variant="secondary">
                    {U.resend}
                  </Button>
                </form>
              )}
              {detail.suspendedAt ? (
                <ConfirmForm action={restoreAction} label={U.restore} summary={U.restoreSummary}>
                  <input type="hidden" name="userId" value={detail.id} />
                  <input type="hidden" name="returnTo" value={self} />
                </ConfirmForm>
              ) : (
                detail.id !== admin.id && (
                  <ConfirmForm action={suspendAction} label={U.suspend} summary={U.suspendSummary} variant="danger">
                    <input type="hidden" name="userId" value={detail.id} />
                    <input type="hidden" name="returnTo" value={self} />
                  </ConfirmForm>
                )
              )}
              {detail.id !== admin.id && !detail.email?.endsWith(`@${ERASED_EMAIL_DOMAIN}`) && (
                <ConfirmForm action={eraseUserAction} label={U.erase} summary={U.eraseSummary} variant="danger">
                  <input type="hidden" name="userId" value={detail.id} />
                </ConfirmForm>
              )}
            </div>
          </Panel>

          <Panel title={U.devices}>
            {detail.devices.length === 0 ? (
              <p className="text-sm text-muted">{U.noDevices}</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {detail.devices.map((d) => (
                  <li key={d.id} className="flex justify-between gap-3">
                    <span>{d.label ?? "–"}</span>
                    <span className="text-muted">{when(d.lastSeenAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={U.orders}>
            {detail.orders.length === 0 ? (
              <p className="text-sm text-muted">{U.none}</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {detail.orders.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 py-1.5">
                    <Link href={`/admin/orders?open=${o.id}`} className="min-w-0 truncate hover:underline">
                      {o.kind} · {formatMoney(o.totalMinor, o.currency)} · {when(o.createdAt)}
                    </Link>
                    <StatusPill status={o.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={U.ledger} actions={<Link href={`/admin/ledger?user=${detail.id}`} className="text-xs text-accent-ink hover:underline">{A.nav.ledger}</Link>}>
            {detail.coinLedger.length === 0 ? (
              <p className="text-sm text-muted">{U.none}</p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {detail.coinLedger.map((r) => (
                  <li key={r.id} className="flex justify-between gap-3 py-1.5">
                    <span className="min-w-0 truncate">
                      {r.action} · {r.reason} · {when(r.createdAt)}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {r.coins > 0 ? "+" : ""}
                      {r.coins.toLocaleString("en-GB")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {detail.groupSeats.length > 0 && (
            <Panel title={U.groups}>
              <ul className="space-y-1 text-sm">
                {detail.groupSeats.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3">
                    <Link href={`/admin/groups?open=${s.groupId}`} className="font-mono hover:underline">
                      {s.group.code} · {s.seatId}
                    </Link>
                    <StatusPill status={s.status} />
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {detail.supportTickets.length > 0 && (
            <Panel title={U.tickets}>
              <ul className="space-y-1 text-sm">
                {detail.supportTickets.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3">
                    <Link href={`/admin/support?open=${t.id}`} className="min-w-0 truncate hover:underline">
                      {t.subject}
                    </Link>
                    <StatusPill status={t.status} />
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </Drawer>
      )}
    </div>
  );
}
