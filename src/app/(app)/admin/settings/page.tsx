import { AdminFlash, type AdminSearchParams } from "@/components/admin/flash";
import { DetailList, PageHeader, Panel, StatusPill } from "@/components/admin/kit";
import { RecoveryCodesForm } from "@/components/admin/recovery-codes";
import { Button, cx, Input, Label, Textarea } from "@/components/ui";
import { setFlagAction, setPricingRuleAction } from "@/lib/actions/admin";
import { adminSignOutAction, endBannerAction, publishBannerAction } from "@/lib/actions/admin-settings";
import { requireAdmin } from "@/lib/admin/access";
import { msAgo } from "@/lib/admin/range";
import { API_CAP_ACTIONS } from "@/lib/admin/service";
import { recoveryCodesLeft } from "@/lib/admin/two-factor";
import { flutterwaveConfigured } from "@/lib/billing/flutterwave/client";
import { formatTransactionTime } from "@/lib/billing/format";
import { getPricing } from "@/lib/billing/config";
import { paystackConfigured } from "@/lib/billing/paystack/client";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { FLAG_KEYS, getFlags } from "@/lib/flags";
import { isProviderConfigured } from "@/lib/oauth";
import { phoneCodesConfigured } from "@/lib/phone/service";
import { blobConfigured } from "@/lib/uploads/blob";

const S = ADMIN_COPY.settings;

const LIMIT_KEYS = [
  "chatDailyUser",
  "chatDailyVisitor",
  "apiDailyCapUsd",
  "apiMonthlyCapUsd",
  "apiCapAction",
  "goodwillLimitCoins",
  "supportSlaPaymentHours",
  "supportSlaOtherHours",
  "maxDevices",
  "marginTargetPct",
  "hostingMonthlyNgn",
] as const;

const when = (d: Date | null | undefined) => (d ? formatTransactionTime(d.toISOString()) : "–");

export default async function AdminSettingsPage({ searchParams }: { searchParams: AdminSearchParams }) {
  const admin = await requireAdmin({ permission: "settings" });
  const dayAgo = msAgo(86_400_000);
  const [{ msg, error }, flags, pricing, codesLeft, banners, lastPaystack, lastFlutterwave, modelErrors, modelCalls] = await Promise.all([
    searchParams,
    getFlags(),
    getPricing(),
    recoveryCodesLeft(admin.id),
    db.siteBanner.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
    db.webhookEvent.findFirst({ where: { processor: "paystack" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.webhookEvent.findFirst({ where: { processor: "flutterwave" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.usageEvent.count({ where: { status: "error", createdAt: { gte: dayAgo } } }),
    db.usageEvent.count({ where: { createdAt: { gte: dayAgo } } }),
  ]);

  const integrations: { name: string; ok: boolean; detail?: string }[] = [
    { name: S.integrations.paystack, ok: paystackConfigured(), detail: S.lastWebhook(when(lastPaystack?.createdAt)) },
    { name: S.integrations.flutterwave, ok: flutterwaveConfigured(), detail: S.lastWebhook(when(lastFlutterwave?.createdAt)) },
    { name: S.integrations.anthropic, ok: Boolean(process.env.ANTHROPIC_API_KEY), detail: S.modelHealth(modelCalls, modelErrors) },
    { name: S.integrations.openai, ok: Boolean(process.env.OPENAI_API_KEY) },
    { name: S.integrations.email, ok: emailConfigured() },
    { name: S.integrations.sms, ok: phoneCodesConfigured() },
    { name: S.integrations.storage, ok: blobConfigured() },
    { name: S.integrations.google, ok: isProviderConfigured("google") },
    { name: S.integrations.cron, ok: Boolean(process.env.CRON_SECRET) },
  ];

  return (
    <div className="space-y-5">
      <AdminFlash msg={msg} error={error} />
      <PageHeader title={ADMIN_COPY.nav.settings} body={S.body} />

      <Panel title={S.flags}>
        <ul className="divide-y divide-line">
          {FLAG_KEYS.map((key) => (
            <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{S.flagNames[key]}</span>
                <span className="block text-xs text-muted">{S.flagHints[key]}</span>
              </span>
              <form action={setFlagAction}>
                <input type="hidden" name="key" value={key} />
                <input type="hidden" name="enabled" value={flags[key] ? "false" : "true"} />
                <button
                  type="submit"
                  role="switch"
                  aria-checked={flags[key]}
                  aria-label={S.flagNames[key]}
                  className={cx("relative h-6 w-11 rounded-full transition-colors", flags[key] ? "bg-accent" : "bg-line-strong")}
                >
                  <span className={cx("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", flags[key] ? "left-5.5" : "left-0.5")} />
                </button>
              </form>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={S.limits}>
        <ul className="divide-y divide-line">
          {LIMIT_KEYS.map((key) => {
            const value = pricing[key];
            return (
              <li key={key} className="py-2">
                <form action={setPricingRuleAction} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="key" value={key} />
                  <input type="hidden" name="returnTo" value="/admin/settings" />
                  <label htmlFor={`limit-${key}`} className="min-w-48 flex-1">
                    <span className="block text-sm font-medium text-ink">{S.limitNames[key]}</span>
                    <span className="block text-xs text-muted">{S.limitHints[key]}</span>
                  </label>
                  {key === "apiCapAction" ? (
                    <select id={`limit-${key}`} name="value" defaultValue={String(value)} className="h-8 rounded-lg border border-line bg-surface px-2 text-xs">
                      {API_CAP_ACTIONS.map((a) => (
                        <option key={a} value={a}>
                          {S.capActions[a]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input id={`limit-${key}`} name="value" defaultValue={value === null ? "" : String(value)} className="h-8 w-32 text-xs" />
                  )}
                  <Button type="submit" size="sm" variant="secondary">
                    {ADMIN_COPY.config.save}
                  </Button>
                </form>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel title={S.integrationsTitle}>
        <ul className="divide-y divide-line text-sm">
          {integrations.map((i) => (
            <li key={i.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="block font-medium text-ink">{i.name}</span>
                {i.detail && <span className="block text-xs text-muted">{i.detail}</span>}
              </span>
              <StatusPill status={i.ok ? "ok" : "failed"} label={i.ok ? S.connected : S.notConfigured} />
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={S.banner}>
        <form action={publishBannerAction} className="space-y-3">
          <div>
            <Label htmlFor="banner-message">{S.bannerMessage}</Label>
            <Textarea id="banner-message" name="message" rows={2} maxLength={280} required />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs text-muted">
              {S.bannerTone}
              <select name="tone" className="mt-1 block h-8 rounded-lg border border-line bg-surface px-2 text-xs">
                <option value="info">{S.tones.info}</option>
                <option value="warning">{S.tones.warning}</option>
                <option value="critical">{S.tones.critical}</option>
              </select>
            </label>
            <label className="text-xs text-muted">
              {S.bannerEnds}
              <Input name="endsAt" type="datetime-local" className="mt-1 h-8 w-48 text-xs" />
            </label>
            <Button type="submit" size="sm">
              {S.publish}
            </Button>
          </div>
        </form>
        {banners.length > 0 && (
          <ul className="mt-4 divide-y divide-line text-sm">
            {banners.map((b) => {
              const live = b.active && (!b.endsAt || b.endsAt > new Date());
              return (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="block text-ink">{b.message}</span>
                    <span className="block text-xs text-muted">
                      {S.tones[b.tone as keyof typeof S.tones] ?? b.tone} · {when(b.startsAt)}
                      {b.endsAt ? ` – ${when(b.endsAt)}` : ""}
                    </span>
                  </span>
                  {live ? (
                    <form action={endBannerAction}>
                      <input type="hidden" name="id" value={b.id} />
                      <Button type="submit" size="sm" variant="ghost">
                        {S.end}
                      </Button>
                    </form>
                  ) : (
                    <StatusPill status="resolved" label={S.ended} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title={S.security}>
        <DetailList items={[[S.codesLeft, codesLeft], [S.role, admin.role]]} />
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <RecoveryCodesForm />
          <form action={adminSignOutAction}>
            <Button type="submit" size="sm" variant="ghost">
              {S.adminSignOut}
            </Button>
          </form>
        </div>
      </Panel>
    </div>
  );
}
