import Link from "next/link";
import { ConfirmForm } from "@/components/admin/confirm-form";
import { AdminFlash } from "@/components/admin/flash";
import { DataTable, DetailList, Drawer, FilterTabs, hrefWith, PageHeader, Panel, StatCard, StatusPill } from "@/components/admin/kit";
import { Button, Input } from "@/components/ui";
import { reviewGroupAction, setPricingRuleAction } from "@/lib/actions/admin";
import { extendGroupAction, holdGroupAction, recheckGroupAction } from "@/lib/actions/admin-groups";
import { requireAdmin } from "@/lib/admin/access";
import { groupBoard, groupDetail, poolHealth, type GroupTab } from "@/lib/admin/groups";
import { maskEmail } from "@/lib/admin/mask";
import { can } from "@/lib/admin/permissions";
import { getPricing } from "@/lib/billing/config";
import type { PricingRules } from "@/lib/billing/defaults";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { BILLING_COPY, packageName } from "@/lib/copy/billing";

const A = ADMIN_COPY;
const G = A.groups;
const TABS = ["live", "review", "ended", "health", "rules"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABELS: Record<Tab, string> = { live: G.tabs.live, review: G.tabs.review, ended: G.tabs.ended, health: G.health, rules: G.rulesLink };
const RULE_KEYS = [
  "groupMinMembers",
  "groupMaxMembers",
  "groupWindowHours",
  "groupOpenLimit",
  "groupWeeklyLimit",
  "groupSharedDeviceHold",
  "groupRiskMedium",
  "groupRiskHigh",
  "seatMaxAttempts",
  "seatLockMinutes",
] as const satisfies readonly (keyof PricingRules)[];

type Params = { tab?: string; open?: string; msg?: string; error?: string };

const when = (d: Date) => formatTransactionTime(d.toISOString());
const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);

function timeLeft(expiresAt: Date, now: number): string {
  const ms = expiresAt.getTime() - now;
  if (ms <= 0) return "–";
  const h = Math.floor(ms / 3_600_000);
  return h >= 1 ? `${h} h` : `${Math.max(1, Math.round(ms / 60_000))} min`;
}

export default async function AdminGroupsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const tab: Tab = TABS.includes(params.tab as Tab) ? (params.tab as Tab) : "live";
  const boardTab = (["live", "review", "ended"] as GroupTab[]).includes(tab as GroupTab) ? (tab as GroupTab) : null;
  const [rows, detail, health, rules] = await Promise.all([
    boardTab ? groupBoard(boardTab) : [],
    params.open ? groupDetail(params.open) : null,
    tab === "health" ? poolHealth() : null,
    getPricing(),
  ]);
  const self = hrefWith("/admin/groups", params, {});
  const closeHref = hrefWith("/admin/groups", params, { open: null });
  const mayAct = can(admin.role, "groups");
  const now = new Date().getTime();

  return (
    <div>
      <AdminFlash msg={params.msg} error={params.error} />
      <PageHeader title={A.nav.groups} body={G.body} />
      <div className="mb-4">
        <FilterTabs path="/admin/groups" params={{ ...params, open: undefined }} name="tab" current={tab === "live" ? "" : tab} options={TABS.map((t) => ({ id: t === "live" ? "" : t, label: TAB_LABELS[t] }))} />
      </div>

      {boardTab && (
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          rowHref={(r) => hrefWith("/admin/groups", params, { open: r.id })}
          empty={G.empty}
          columns={[
            { label: G.cols.code, primary: true, cell: (r) => <span className="font-mono">{r.code}</span> },
            { label: G.cols.pkg, cell: (r) => packageName(r.packageId) },
            { label: G.cols.members, align: "right", cell: (r) => `${r.paidCount} / ${r.min}–${r.max}` },
            {
              label: G.cols.risk,
              cell: (r) =>
                boardTab === "review" && r.flagReason === "manual" ? (
                  <StatusPill status="warning" label={G.reasons.manual} />
                ) : (
                  <StatusPill status={r.risk.level} label={`${G.risk[r.risk.level]} · ${r.risk.score}`} />
                ),
            },
            boardTab === "ended"
              ? { label: G.cols.ended, cell: (r) => <StatusPill status={r.phase} label={BILLING_COPY.groups.phases?.[r.phase] ?? r.phase} /> }
              : { label: G.cols.left, align: "right", cell: (r) => timeLeft(r.expiresAt, now) },
          ]}
        />
      )}

      {health && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatCard label={G.healthItems.open} value={health.open} />
          <StatCard label={G.healthItems.created} value={health.created} />
          <StatCard label={G.healthItems.fillRate} value={pct(health.fillRate)} tone={health.fillRate != null && health.fillRate < 0.4 ? "warn" : "neutral"} />
          <StatCard label={G.healthItems.hoursToFill} value={health.medianHoursToFill == null ? "–" : G.hours(health.medianHoursToFill)} />
          <StatCard label={G.healthItems.heldRate} value={pct(health.heldRate)} tone={health.heldRate != null && health.heldRate > 0.15 ? "bad" : "neutral"} />
          <StatCard label={G.healthItems.seats} value={health.seatsPaid} />
          <StatCard label={G.healthItems.converted} value={health.seatsConverted} />
          <StatCard label={G.healthItems.refunded} value={health.seatsRefunded} />
          <StatCard label={G.healthItems.pending} value={health.seatsPending} />
        </div>
      )}

      {tab === "rules" && (
        <Panel title={G.rulesLink} actions={<Link href="/admin/config" className="text-xs text-accent-ink hover:underline">{A.nav.config}</Link>}>
          <ul className="divide-y divide-line">
            {RULE_KEYS.map((key) => (
              <li key={key} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm text-ink">{G.ruleLabels[key] ?? key}</span>
                {can(admin.role, "settings") ? (
                  <form action={setPricingRuleAction} className="flex items-center gap-2">
                    <input type="hidden" name="key" value={key} />
                    <input type="hidden" name="returnTo" value={self} />
                    <Input name="value" type="number" min={0} defaultValue={String(rules[key])} aria-label={key} className="h-8 w-24 text-xs" />
                    <Button type="submit" size="sm" variant="secondary">
                      {A.config.save}
                    </Button>
                  </form>
                ) : (
                  <span className="text-sm tabular-nums">{String(rules[key])}</span>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {detail && (
        <Drawer title={detail.group.code} closeHref={closeHref}>
          <Panel title={G.details}>
            <DetailList
              items={[
                [G.cols.pkg, packageName(detail.group.packageId)],
                [G.status, <StatusPill key="s" status={detail.group.flagged ? "warning" : detail.phase} label={detail.group.flagged ? G.tabs.review : (BILLING_COPY.groups.phases?.[detail.phase] ?? detail.phase)} />],
                [G.cols.members, `${detail.group.paidCount} / ${detail.min}–${detail.max}`],
                [G.window, when(detail.group.expiresAt)],
                [G.cols.risk, `${G.risk[detail.risk.level]} · ${G.score(detail.risk.score)}`],
              ]}
            />
          </Panel>

          <Panel title={G.signals}>
            {detail.risk.reasons.length === 0 && detail.group.flagReason !== "manual" ? (
              <p className="text-sm text-muted">{G.noSignals}</p>
            ) : (
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {detail.group.flagReason === "manual" && <li>{G.reasons.manual}</li>}
                {detail.risk.reasons.map((r) => (
                  <li key={r}>{G.reasons[r] ?? r}</li>
                ))}
              </ul>
            )}
          </Panel>

          {mayAct && (
            <Panel title={G.actions}>
              <div className="flex flex-wrap gap-2">
                {detail.group.flagged ? (
                  <>
                    <ConfirmForm action={reviewGroupAction} label={G.approve} summary={G.approveSummary}>
                      <input type="hidden" name="groupId" value={detail.group.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <input type="hidden" name="returnTo" value={self} />
                    </ConfirmForm>
                    <ConfirmForm action={reviewGroupAction} label={G.reject} summary={G.rejectSummary} variant="danger">
                      <input type="hidden" name="groupId" value={detail.group.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <input type="hidden" name="returnTo" value={self} />
                    </ConfirmForm>
                  </>
                ) : (
                  <ConfirmForm action={holdGroupAction} label={G.hold} summary={G.holdSummary} variant="danger">
                    <input type="hidden" name="groupId" value={detail.group.id} />
                    <input type="hidden" name="returnTo" value={self} />
                  </ConfirmForm>
                )}
                {detail.group.status === "open" && (
                  <ConfirmForm action={extendGroupAction} label={G.extend} summary={G.extendSummary}>
                    <input type="hidden" name="groupId" value={detail.group.id} />
                    <input type="hidden" name="returnTo" value={self} />
                    <Input name="hours" type="number" min={1} max={72} defaultValue="24" required aria-label={G.extendHours} className="mb-2 h-8 w-24 text-xs" />
                  </ConfirmForm>
                )}
                <form action={recheckGroupAction}>
                  <input type="hidden" name="groupId" value={detail.group.id} />
                  <input type="hidden" name="returnTo" value={self} />
                  <Button type="submit" size="sm" variant="ghost">
                    {G.recheck}
                  </Button>
                </form>
              </div>
            </Panel>
          )}

          <Panel title={G.seats}>
            <ul className="divide-y divide-line text-xs">
              {detail.group.seats.map((s, i) => (
                <li key={s.id} className="space-y-1 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/admin/users?open=${s.user.id}`} className="min-w-0 truncate text-ink hover:underline">
                      #{i + 1} · {maskEmail(s.user.email) || s.user.id}
                    </Link>
                    <StatusPill status={s.status} label={BILLING_COPY.groups.seatStatuses[s.status] ?? s.status} />
                  </div>
                  <p className="text-muted">
                    {G.accountAge}: {when(s.user.createdAt)}
                    {s.deviceId && ` · device ${s.deviceId.slice(0, 6)}`}
                    {s.ipHash && ` · network ${s.ipHash.slice(0, 6)}`}
                    {s.payerFingerprint && ` · card ${s.payerFingerprint.slice(0, 6)}`}
                  </p>
                  {s.flags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {s.flags.map((f) => (
                        <StatusPill key={f} status="medium" label={G.reasons[f] ?? f} />
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Panel>

          {detail.group.orders.length > 0 && (
            <Panel title={G.orders}>
              <ul className="divide-y divide-line text-sm">
                {detail.group.orders.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 py-1.5">
                    <Link href={`/admin/orders?open=${o.id}`} className="min-w-0 truncate hover:underline">
                      {formatMoney(o.totalMinor, o.currency)} · {when(o.createdAt)}
                    </Link>
                    <StatusPill status={o.status} />
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title={G.timeline}>
            <ol className="space-y-2 border-l border-line pl-4 text-sm">
              {detail.events.map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[1.3rem] top-1.5 size-2 rounded-full bg-accent" aria-hidden />
                  <span className="text-ink">{G.events[e.kind] ?? e.kind}</span>
                  {e.detail && <span className="text-muted"> · {e.detail}</span>}
                  <span className="block text-xs text-muted">{when(e.at)}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </Drawer>
      )}
    </div>
  );
}
