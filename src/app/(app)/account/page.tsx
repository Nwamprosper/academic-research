import { Badge, Card } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { logoutAction } from "@/lib/actions/auth";
import { db } from "@/lib/db";
import { formatName } from "@/lib/format-name";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Account" };

const PROVIDER_LABELS: Record<string, string> = { google: "Google" };

export default async function AccountPage() {
  const user = await requireUser();
  const [projects, savedPapers, searches, accounts, hasPassword] = await Promise.all([
    db.project.count({ where: { userId: user.id } }),
    db.savedPaper.count({ where: { project: { userId: user.id } } }),
    db.search.count({ where: { userId: user.id } }),
    db.account.findMany({ where: { userId: user.id }, select: { provider: true } }),
    db.user.count({ where: { id: user.id, passwordHash: { not: null } } }),
  ]);

  const methods = [
    ...(hasPassword ? ["Email and password"] : []),
    ...accounts.map((a) => PROVIDER_LABELS[a.provider] ?? a.provider),
  ];

  const rows: [string, React.ReactNode][] = [
    ["Name", formatName(user.name)],
    ["Email", user.email ?? <span className="text-faint">Not shared by your sign-in provider</span>],
    ["Sign-in", methods.join(", ") || "—"],
    ["Plan", <Badge key="plan" tone="accent">{user.plan === "free" ? "Free" : user.plan}</Badge>],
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

      <form action={logoutAction} className="mt-8">
        <SubmitButton variant="secondary" pendingText="Signing out…">Sign out</SubmitButton>
      </form>
    </div>
  );
}
