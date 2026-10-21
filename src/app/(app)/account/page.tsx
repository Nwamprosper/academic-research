import Link from "next/link";
import { auth } from "@/auth";
import { DeviceList } from "@/components/device-list";
import { StorageBar } from "@/components/storage-bar";
import { PlanBadge } from "@/components/plan-badge";
import { SignOutButton } from "@/components/sign-out-button";
import { buttonClass, Card } from "@/components/ui";
import { DisplayMenu } from "@/components/display-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { PageHeader } from "@/components/ui/page-header";
import { SubmitButton } from "@/components/submit-button";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { devAddCoinsAction, devGrantPackageAction, devResetCoinsAction } from "@/lib/actions/billing-dev";
import { marketingAction, quietModeAction, requestDeletionAction } from "@/lib/actions/legal";
import { FEEDBACK_COPY } from "@/lib/copy/feedback";
import { promptsOff } from "@/lib/feedback/prompt-state";
import { LEGAL_COPY } from "@/lib/copy/legal";
import { marketingOptedIn } from "@/lib/legal/consent";
import { adminRoleFor } from "@/lib/admin/access";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { getPackages, getPricing } from "@/lib/billing/config";
import { BILLING_HREF, PRICING_HREF, WALLET_HREF } from "@/lib/billing/links";
import { packageName } from "@/lib/copy/billing";
import { COINS_COPY } from "@/lib/copy/coins";
import { ACCOUNT_HUB_COPY, PLANS_COPY } from "@/lib/copy/plans";
import { db } from "@/lib/db";
import { formatName } from "@/lib/format-name";
import { listDevices } from "@/lib/security/devices";
import { requireUser } from "@/lib/session";
import { storageSummary } from "@/lib/uploads/service";

export const metadata = { title: "Account" };

const PROVIDER_LABELS: Record<string, string> = { google: "Google" };

const linkClass = "text-xs font-semibold text-accent-ink hover:underline";
const LA = LEGAL_COPY.account;
const Q = FEEDBACK_COPY.quiet;

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ privacy?: string; deletion?: string; quiet?: string }> }) {
  const user = await requireUser();
  const devTools = process.env.NODE_ENV !== "production";
  const [{ privacy: privacyFlash, deletion: deletionFlash, quiet: quietFlash }, marketing, quiet, consents] = await Promise.all([
    searchParams,
    marketingOptedIn(user.id),
    promptsOff(user.id),
    db.consentRecord.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20, select: { documentType: true, version: true, createdAt: true } }),
  ]);
  const latestConsents = [...new Map(consents.map((c) => [`${c.documentType}:${c.version}`, c])).values()].slice(0, 4);
  const [projects, savedPapers, searches, accounts, hasPassword, storage, devices, pricing, session, packages] = await Promise.all([
    db.project.count({ where: { userId: user.id } }),
    db.savedPaper.count({ where: { project: { userId: user.id } } }),
    db.search.count({ where: { userId: user.id } }),
    db.account.findMany({ where: { userId: user.id }, select: { provider: true } }),
    db.user.count({ where: { id: user.id, passwordHash: { not: null } } }),
    storageSummary(user.id),
    listDevices(user.id),
    getPricing(),
    auth(),
    devTools ? getPackages() : [],
  ]);

  const methods = [
    ...(hasPassword ? ["Email and password"] : []),
    ...accounts.map((a) => PROVIDER_LABELS[a.provider] ?? a.provider),
  ];

  const rows: [string, React.ReactNode][] = [
    ["Name", formatName(user.name)],
    ["Email", user.email ?? <span className="text-faint">Not shared by your sign-in provider</span>],
    ["Sign-in", methods.join(", ") || "—"],
    [
      "Plan",
      <span key="plan" className="flex flex-wrap items-center gap-3">
        <PlanBadge plan={user.plan} />
        <Link href={PRICING_HREF} className={linkClass}>
          {COINS_COPY.viewPlans}
        </Link>
        <Link href={BILLING_HREF} className={linkClass}>
          {PLANS_COPY.billingLink}
        </Link>
        <Link href={WALLET_HREF} className={linkClass}>
          {PLANS_COPY.walletLink}
        </Link>
      </span>,
    ],
    ["Member since", user.createdAt.toLocaleDateString("en-GB", { dateStyle: "long" })],
  ];

  const deviceRows = devices.map((d) => ({
    id: d.id,
    label: d.label ?? "Unknown browser",
    lastSeen: d.lastSeenAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    current: d.deviceKey === session?.deviceKey,
  }));

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <PageHeader title="Account" className="mb-0" />

      <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex items-center gap-3">
          <PlanBadge plan={user.plan} />
          <span className="text-sm font-semibold text-ink">{ACCOUNT_HUB_COPY.planCard.title}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={PRICING_HREF} className={buttonClass("primary", "lg")}>
            {ACCOUNT_HUB_COPY.planCard.prices}
          </Link>
          <Link href={`${PRICING_HREF}#top-ups`} className={buttonClass("secondary", "lg")}>
            {ACCOUNT_HUB_COPY.planCard.topUp}
          </Link>
        </div>
      </Card>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {ACCOUNT_HUB_COPY.groups.map((g) => (
          <Card key={g.title} className="p-0">
            <h2 className="px-5 pt-4 text-xs font-semibold text-faint">{g.title}</h2>
            <ul className="pb-1.5">
              {g.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="flex min-h-11 items-center px-5 text-sm font-medium text-ink hover:bg-sunken">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <Card className="mt-3 flex items-center justify-between gap-3 px-5 py-3 min-[600px]:hidden">
        <span className="text-sm font-semibold text-ink">Display</span>
        <div className="flex items-center gap-2">
          <DisplayMenu />
          <ThemeToggle />
        </div>
      </Card>

      <Card className="mt-8 p-0">
        <dl className="divide-y divide-line">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[8rem_1fr] items-center gap-4 px-5 py-3.5 text-sm">
              <dt className="text-faint">{label}</dt>
              <dd className="min-w-0 break-words text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {storage.quotaBytes > 0 && (
        <Card id="storage" className="mt-3 scroll-mt-20 px-5 py-4">
          <StorageBar storage={storage} />
        </Card>
      )}

      <div className="mt-6 grid grid-cols-3 gap-3">
        {[
          ["Projects", projects],
          ["Saved papers", savedPapers],
          ["Searches", searches],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-sunken/70 px-4 py-4">
            <p className="text-2xl font-bold tabular-nums">{value}</p>
            <p className="mt-0.5 text-xs text-muted">{label}</p>
          </div>
        ))}
      </div>

      {deviceRows.length > 0 && <DeviceList devices={deviceRows} maxDevices={pricing.maxDevices} />}

      <section id="prompts" className="mt-8 scroll-mt-20" aria-labelledby="prompts-title">
        <h2 id="prompts-title" className="text-base font-bold text-ink">
          {Q.title}
        </h2>
        <Card className="mt-3 p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
            <p className="min-w-0 flex-1 text-ink">{quiet ? Q.on : Q.off}</p>
            <form action={quietModeAction}>
              <input type="hidden" name="on" value={quiet ? "0" : "1"} />
              <SubmitButton variant="secondary" size="sm">
                {quiet ? Q.turnOff : Q.turnOn}
              </SubmitButton>
            </form>
          </div>
          {quietFlash && (
            <p className="border-t border-line px-5 py-2.5 text-xs text-muted" role="status">
              {quietFlash === "on" ? Q.savedOn : Q.savedOff}
            </p>
          )}
        </Card>
      </section>

      <section id="privacy" className="mt-8 scroll-mt-20" aria-labelledby="privacy-title">
        <h2 id="privacy-title" className="text-base font-bold text-ink">
          {LA.title}
        </h2>
        <Card className="mt-3 divide-y divide-line p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
            <p className="text-ink">{marketing ? LA.marketingOn : LA.marketingOff}</p>
            <form action={marketingAction}>
              <input type="hidden" name="optIn" value={marketing ? "0" : "1"} />
              <SubmitButton variant="secondary" size="sm">
                {marketing ? LA.withdraw : LA.optIn}
              </SubmitButton>
            </form>
          </div>
          {privacyFlash && <p className="px-5 py-2.5 text-xs text-muted" role="status">{privacyFlash === "out" ? LA.withdrawn : LA.optedIn}</p>}
          {latestConsents.length > 0 && (
            <div className="px-5 py-4 text-sm">
              <p className="text-xs font-semibold text-faint">{LA.documents}</p>
              <ul className="mt-1.5 space-y-1 text-muted">
                {latestConsents.map((c) => (
                  <li key={`${c.documentType}:${c.version}`}>
                    <Link href={`/${c.documentType}`} className="hover:underline">
                      {LA.accepted(LEGAL_COPY.titles[c.documentType] ?? c.documentType, c.version, c.createdAt.toLocaleDateString("en-GB", { dateStyle: "long" }))}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="px-5 py-4 text-sm">
            <p className="font-semibold text-ink">{LA.deletionTitle}</p>
            <p className="mt-1 text-muted">{LA.deletionBody}</p>
            {deletionFlash ? (
              <p className="mt-3 text-sm text-accent-ink" role="status">
                {deletionFlash === "open" ? LA.deletionOpen : LA.deletionSent}
              </p>
            ) : (
              <form action={requestDeletionAction} className="mt-3">
                <ConfirmSubmit confirm={LA.deletionConfirm}>{LA.deletionButton}</ConfirmSubmit>
              </form>
            )}
          </div>
        </Card>
      </section>

      {devTools && (
        <section className="mt-8 rounded-2xl border border-dashed border-paywall/40 bg-paywall-bg p-5" aria-labelledby="dev-tools">
          <h2 id="dev-tools" className="text-sm font-semibold text-paywall">
            {PLANS_COPY.devTitle}
          </h2>
          <p className="mt-1 text-xs text-muted">{PLANS_COPY.devNote}</p>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <form action={devGrantPackageAction} className="flex items-end gap-2">
              <label className="text-xs font-semibold text-ink">
                {PLANS_COPY.devPlan}
                <select name="package" className="mt-1 block h-8 rounded-lg border border-line bg-surface px-2 text-sm text-ink">
                  {packages
                    .filter((p) => p.kind !== "topup")
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {packageName(p.id)}
                      </option>
                    ))}
                </select>
              </label>
              <SubmitButton variant="secondary" size="sm" pendingText={PLANS_COPY.devGrant}>
                {PLANS_COPY.devGrant}
              </SubmitButton>
            </form>
            <form action={devAddCoinsAction} className="flex items-end gap-2">
              <label className="text-xs font-semibold text-ink">
                {PLANS_COPY.devCoins}
                <input name="coins" type="number" min={1} max={100000} defaultValue={500} className="mt-1 block h-8 w-24 rounded-lg border border-line bg-surface px-2 text-sm text-ink" />
              </label>
              <SubmitButton variant="secondary" size="sm" pendingText={PLANS_COPY.devAdd}>
                {PLANS_COPY.devAdd}
              </SubmitButton>
            </form>
            <form action={devResetCoinsAction}>
              <SubmitButton variant="secondary" size="sm" pendingText={PLANS_COPY.devReset}>
                {PLANS_COPY.devReset}
              </SubmitButton>
            </form>
          </div>
        </section>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <SignOutButton className={buttonClass("secondary")} />
        {user.emailVerified && (await adminRoleFor(user.email)) && (
          <Link href="/admin" className={buttonClass("ghost")}>
            {ADMIN_COPY.title}
          </Link>
        )}
      </div>
    </div>
  );
}
