import { AdminFlash, type AdminSearchParams } from "@/components/admin/flash";
import { PageHeader, Panel, StatusPill } from "@/components/admin/kit";
import { Button, Input } from "@/components/ui";
import { cancelConfigChangeAction, setActionCostAction, setPackageAction, setPricingRuleAction } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/admin/access";
import { configHistory } from "@/lib/admin/service";
import { getActionCosts, getPackages, getPricing } from "@/lib/billing/config";
import { formatMoney, formatTransactionTime } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { packageName } from "@/lib/copy/billing";
import { db } from "@/lib/db";

const C = ADMIN_COPY.config;

function ruleText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

function summarise(value: unknown): string {
  if (value === null || value === undefined) return "–";
  if (typeof value !== "object") return String(value);
  return Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => (k === "value" ? ruleText(v) || "–" : `${k} ${ruleText(v)}`))
    .join(", ");
}

function EffectiveAt({ id }: { id: string }) {
  return (
    <label className="text-xs text-muted">
      {C.effectiveAt}
      <Input id={id} name="effectiveAt" type="datetime-local" className="mt-1 h-8 w-48 text-xs" />
    </label>
  );
}

export default async function AdminConfigPage({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin({ permission: "settings" });
  const [{ msg, error }, packages, pricing, costs, history, scheduled] = await Promise.all([
    searchParams,
    getPackages({ all: true }),
    getPricing(),
    getActionCosts(),
    configHistory(30),
    db.configChange.findMany({ where: { status: "scheduled" }, orderBy: { effectiveAt: "asc" } }),
  ]);

  return (
    <section className="space-y-6">
      <AdminFlash msg={msg} error={error} />
      <PageHeader title={C.title} body={C.body} />

      <Panel title={C.scheduled}>
        {scheduled.length === 0 ? (
          <p className="text-sm text-muted">{C.noScheduled}</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {scheduled.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block font-mono text-xs text-ink">
                    {c.kind} · {c.key}
                  </span>
                  <span className="block text-xs text-muted">
                    {C.change(summarise(c.before), summarise(c.after))} · {C.applies(formatTransactionTime(c.effectiveAt.toISOString()))}
                  </span>
                </span>
                <form action={cancelConfigChangeAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <Button type="submit" size="sm" variant="ghost">
                    {C.cancel}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={C.packages}>
        <ul className="space-y-3">
          {packages.map((p) => (
            <li key={p.id} className="rounded-xl border border-line p-3">
              <form action={setPackageAction} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={p.id} />
                <div className="min-w-40 flex-1">
                  <p className="text-sm font-semibold text-ink">{packageName(p.id)}</p>
                  <p className="font-mono text-xs text-muted">
                    {p.id} · {p.kind} · {formatMoney(p.priceMinor, p.currency)}
                  </p>
                </div>
                <label className="text-xs text-muted">
                  {C.price}
                  <Input name="priceMajor" type="number" min={0} step={0.01} defaultValue={p.priceMinor / 100} className="mt-1 h-8 w-32 text-xs" required />
                </label>
                <label className="text-xs text-muted">
                  {C.coins}
                  <Input name="coins" type="number" min={0} step={1} defaultValue={p.coins} className="mt-1 h-8 w-24 text-xs" required />
                </label>
                <label className="flex h-8 items-center gap-2 text-xs text-muted">
                  <input name="active" type="checkbox" defaultChecked={p.active} className="size-4 accent-accent" />
                  {C.active}
                </label>
                <EffectiveAt id={`pkg-at-${p.id}`} />
                <Button type="submit" size="sm" variant="secondary">
                  {C.save}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={C.rules}>
        <p className="mb-2 text-xs text-muted">{C.rulesHint}</p>
        <ul className="divide-y divide-line">
          {Object.entries(pricing).map(([key, value]) => (
            <li key={key} className="py-2">
              <form action={setPricingRuleAction} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="key" value={key} />
                <label htmlFor={`rule-${key}`} className="min-w-48 flex-1 self-center font-mono text-xs text-ink">
                  {key}
                </label>
                <Input id={`rule-${key}`} name="value" defaultValue={ruleText(value)} className="h-8 w-36 text-xs" />
                <EffectiveAt id={`rule-at-${key}`} />
                <Button type="submit" size="sm" variant="secondary">
                  {C.save}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={C.costs}>
        <ul className="divide-y divide-line">
          {Object.entries(costs).map(([action, coins]) => (
            <li key={action} className="py-2">
              <form action={setActionCostAction} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="action" value={action} />
                <label htmlFor={`cost-${action}`} className="min-w-48 flex-1 self-center font-mono text-xs text-ink">
                  {action}
                </label>
                <Input id={`cost-${action}`} name="coins" type="number" min={0} step={1} defaultValue={coins} className="h-8 w-24 text-xs" required />
                <EffectiveAt id={`cost-at-${action}`} />
                <Button type="submit" size="sm" variant="secondary">
                  {C.save}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={C.history}>
        <ul className="divide-y divide-line text-xs">
          {history.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="font-mono text-ink">
                  {c.kind} · {c.key}
                </span>
                <span className="text-muted"> · {C.change(summarise(c.before), summarise(c.after))}</span>
              </span>
              <span className="flex items-center gap-2 text-muted">
                {formatTransactionTime(c.effectiveAt.toISOString())}
                <StatusPill status={c.status} />
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  );
}
