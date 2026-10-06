import { AdminFlash, type AdminSearchParams } from "@/components/admin/flash";
import { Button, Card, Input } from "@/components/ui";
import { setActionCostAction, setPackageAction, setPricingRuleAction } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/admin/access";
import { getActionCosts, getPackages, getPricing } from "@/lib/billing/config";
import { formatMoney } from "@/lib/billing/format";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { packageName } from "@/lib/copy/billing";

const C = ADMIN_COPY.config;

function ruleText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

export default async function AdminConfigPage({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const [{ msg, error }, packages, pricing, costs] = await Promise.all([searchParams, getPackages({ all: true }), getPricing(), getActionCosts()]);

  return (
    <section className="space-y-8">
      <div>
        <AdminFlash msg={msg} error={error} />
        <h2 className="text-lg font-bold text-ink">{C.title}</h2>
        <p className="mt-1 text-sm text-muted">{C.body}</p>
      </div>

      <div>
        <h3 className="text-base font-bold text-ink">{C.packages}</h3>
        <ul className="mt-2 space-y-2">
          {packages.map((p) => (
            <li key={p.id}>
              <Card className="p-4">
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
                    <Input name="priceMinor" type="number" min={0} step={1} defaultValue={p.priceMinor} className="mt-1 w-36" required />
                  </label>
                  <label className="text-xs text-muted">
                    {C.coins}
                    <Input name="coins" type="number" min={0} step={1} defaultValue={p.coins} className="mt-1 w-28" required />
                  </label>
                  <label className="flex h-10 items-center gap-2 text-xs text-muted">
                    <input name="active" type="checkbox" defaultChecked={p.active} className="size-4 accent-accent" />
                    {C.active}
                  </label>
                  <Button type="submit" size="sm" variant="secondary">
                    {C.save}
                  </Button>
                </form>
              </Card>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="text-base font-bold text-ink">{C.rules}</h3>
        <p className="mt-1 text-xs text-muted">{C.rulesHint}</p>
        <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface">
          {Object.entries(pricing).map(([key, value]) => (
            <li key={key} className="px-4 py-2">
              <form action={setPricingRuleAction} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="key" value={key} />
                <label htmlFor={`rule-${key}`} className="min-w-48 flex-1 font-mono text-xs text-ink">
                  {key}
                </label>
                <Input id={`rule-${key}`} name="value" defaultValue={ruleText(value)} className="h-8 w-40 text-xs" />
                <Button type="submit" size="sm" variant="secondary">
                  {C.save}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="text-base font-bold text-ink">{C.costs}</h3>
        <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface">
          {Object.entries(costs).map(([action, coins]) => (
            <li key={action} className="px-4 py-2">
              <form action={setActionCostAction} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="action" value={action} />
                <label htmlFor={`cost-${action}`} className="min-w-48 flex-1 font-mono text-xs text-ink">
                  {action}
                </label>
                <Input id={`cost-${action}`} name="coins" type="number" min={0} step={1} defaultValue={coins} className="h-8 w-28 text-xs" required />
                <Button type="submit" size="sm" variant="secondary">
                  {C.save}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
