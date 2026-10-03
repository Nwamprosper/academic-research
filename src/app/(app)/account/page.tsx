import Link from "next/link";
import { StorageBar } from "@/components/storage-bar";
import { PlanBadge } from "@/components/plan-badge";
import { Card } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { devResetCoinsAction, devSetPlanAction } from "@/lib/actions/billing-dev";
import { logoutAction } from "@/lib/actions/auth";
import { PLAN_IDS } from "@/lib/billing/defaults";
import { PLANS_HREF } from "@/lib/billing/links";
import { COINS_COPY } from "@/lib/copy/coins";
import { PLANS_COPY, planName } from "@/lib/copy/plans";
import { db } from "@/lib/db";
import { formatName } from "@/lib/format-name";
import { requireUser } from "@/lib/session";
import { storageSummary } from "@/lib/uploads/service";

export const metadata = { title: "Account" };

const PROVIDER_LABELS: Record<string, string> = { google: "Google" };

export default async function AccountPage() {
  const user = await requireUser();
  const [projects, savedPapers, searches, accounts, hasPassword, storage] = await Promise.all([
    db.project.count({ where: { userId: user.id } }),
    db.savedPaper.count({ where: { project: { userId: user.id } } }),
    db.search.count({ where: { userId: user.id } }),
    db.account.findMany({ where: { userId: user.id }, select: { provider: true } }),
    db.user.count({ where: { id: user.id, passwordHash: { not: null } } }),
    storageSummary(user.id),
  ]);
  const devTools = process.env.NODE_ENV !== "production";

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
        <Link href={PLANS_HREF} className="text-xs font-semibold text-accent-ink hover:underline">
          {COINS_COPY.viewPlans}
        </Link>
      </span>,
    ],
    ["Member since", user.createdAt.toLocaleDateString("en-GB", { dateStyle: "long" })],
  ];

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Account</h1>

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
        <Card className="mt-3 px-5 py-4">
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

      {devTools && (
        <section className="mt-8 rounded-2xl border border-dashed border-paywall/40 bg-paywall-bg p-5" aria-labelledby="dev-tools">
          <h2 id="dev-tools" className="text-sm font-semibold text-paywall">
            {PLANS_COPY.devTitle}
          </h2>
          <p className="mt-1 text-xs text-muted">{PLANS_COPY.devNote}</p>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <form action={devSetPlanAction} className="flex items-end gap-2">
              <label className="text-xs font-semibold text-ink">
                {PLANS_COPY.devPlan}
                <select
                  name="plan"
                  defaultValue={user.plan}
                  className="mt-1 block h-8 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
                >
                  {PLAN_IDS.map((id) => (
                    <option key={id} value={id}>
                      {planName(id)}
                    </option>
                  ))}
                </select>
              </label>
              <SubmitButton variant="secondary" size="sm" pendingText={PLANS_COPY.devSwitch}>
                {PLANS_COPY.devSwitch}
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

      <form action={logoutAction} className="mt-8">
        <SubmitButton variant="secondary" pendingText="Signing out…">Sign out</SubmitButton>
      </form>
    </div>
  );
}
