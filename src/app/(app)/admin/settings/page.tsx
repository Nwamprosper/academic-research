import { AdminFlash, type AdminSearchParams } from "@/components/admin/flash";
import { DetailList, PageHeader, Panel, StatusPill } from "@/components/admin/kit";
import { RecoveryCodesForm } from "@/components/admin/recovery-codes";
import { Button, cx, Input, Label, Textarea } from "@/components/ui";
import { setFeedbackSettingAction, setFlagAction, setPricingRuleAction } from "@/lib/actions/admin";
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
import { getFeedbackConfig } from "@/lib/feedback/config";
import { formatHandlesText, formatReviewSitesText, PROMPT_RULES_DEFAULTS, type PromptRules } from "@/lib/feedback/config-schema";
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
  "payoutMinimumKobo",
  "payoutReferralOnly",
] as const;

const F = S.feedback;
const RULE_KEYS = Object.keys(PROMPT_RULES_DEFAULTS) as (keyof PromptRules)[];

const when = (d: Date | null | undefined) => (d ? formatTransactionTime(d.toISOString()) : "–");

export default async function AdminSettingsPage({ searchParams }: { searchParams: AdminSearchParams }) {
  const admin = await requireAdmin({ permission: "settings" });
  const dayAgo = msAgo(86_400_000);
  const [{ msg, error }, flags, feedback, pricing, codesLeft, banners, lastPaystack, lastFlutterwave, modelErrors, modelCalls] = await Promise.all([
    searchParams,
    getFlags(),
    getFeedbackConfig(),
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

      <Panel title={F.title}>
        <p className="text-xs text-muted">{F.body}</p>

        <form action={setFeedbackSettingAction} className="mt-4">
          <input type="hidden" name="key" value="promptRules" />
          <h3 className="text-sm font-semibold text-ink">{F.rules}</h3>
          <ul className="mt-2 divide-y divide-line">
            {RULE_KEYS.map((key) => (
              <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <label htmlFor={`rule-${key}`} className="min-w-48 flex-1 text-sm text-ink">
                  {F.ruleNames[key]}
                </label>
                {key === "enabled" ? (
                  <input id={`rule-${key}`} name={key} type="checkbox" defaultChecked={feedback.promptRules.enabled} className="size-4 accent-accent" />
                ) : (
                  <Input id={`rule-${key}`} name={key} type="number" min={0} defaultValue={feedback.promptRules[key] as number} className="h-8 w-24 text-xs" />
                )}
              </li>
            ))}
          </ul>
          <Button type="submit" size="sm" variant="secondary" className="mt-2">
            {ADMIN_COPY.config.save}
          </Button>
        </form>

        <form action={setFeedbackSettingAction} className="mt-6 space-y-2">
          <input type="hidden" name="key" value="supportHours" />
          <h3 className="text-sm font-semibold text-ink">{F.hours}</h3>
          <p className="text-xs text-muted">{F.hoursHint}</p>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="sr-only">{F.hours}</legend>
            {F.days.map((label, day) => (
              <label key={label} className="flex items-center gap-1.5 text-xs text-ink">
                <input type="checkbox" name="days" value={day} defaultChecked={feedback.supportHours.days.includes(day)} className="size-4 accent-accent" />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs text-muted">
              {F.opens}
              <Input name="openHour" type="number" min={0} max={23} defaultValue={feedback.supportHours.openHour} className="mt-1 h-8 w-20 text-xs" />
            </label>
            <label className="text-xs text-muted">
              {F.closes}
              <Input name="closeHour" type="number" min={1} max={24} defaultValue={feedback.supportHours.closeHour} className="mt-1 h-8 w-20 text-xs" />
            </label>
            <Button type="submit" size="sm" variant="secondary">
              {ADMIN_COPY.config.save}
            </Button>
          </div>
        </form>

        <form action={setFeedbackSettingAction} className="mt-6 space-y-2">
          <input type="hidden" name="key" value="socialHandles" />
          <Label htmlFor="feedback-handles">{F.handles}</Label>
          <p className="text-xs text-muted">{F.handlesHint}</p>
          <Textarea id="feedback-handles" name="value" rows={4} defaultValue={formatHandlesText(feedback.socialHandles)} className="font-mono text-xs" />
          <Button type="submit" size="sm" variant="secondary">
            {ADMIN_COPY.config.save}
          </Button>
        </form>

        <form action={setFeedbackSettingAction} className="mt-6 space-y-2">
          <input type="hidden" name="key" value="reviewSites" />
          <Label htmlFor="feedback-review-sites">{F.reviewSites}</Label>
          <p className="text-xs text-muted">{F.reviewSitesHint}</p>
          <Textarea id="feedback-review-sites" name="value" rows={3} defaultValue={formatReviewSitesText(feedback.reviewSites)} className="font-mono text-xs" />
          <Button type="submit" size="sm" variant="secondary">
            {ADMIN_COPY.config.save}
          </Button>
        </form>

        <form action={setFeedbackSettingAction} className="mt-6 space-y-2">
          <input type="hidden" name="key" value="captionTemplates" />
          <Label htmlFor="feedback-captions">{F.captions}</Label>
          <p className="text-xs text-muted">{F.captionsHint}</p>
          <Textarea id="feedback-captions" name="value" rows={6} defaultValue={feedback.captionTemplates.join("\n")} className="text-xs" />
          <Button type="submit" size="sm" variant="secondary">
            {ADMIN_COPY.config.save}
          </Button>
        </form>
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
