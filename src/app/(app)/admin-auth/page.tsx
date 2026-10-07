import { redirect } from "next/navigation";
import { TwoFactorForm } from "@/components/admin/two-factor-form";
import { Card } from "@/components/ui";
import { hasAdminSession, requireAdmin } from "@/lib/admin/access";
import { setupInfo, twoFactorEnabled } from "@/lib/admin/two-factor";
import { ADMIN_COPY } from "@/lib/copy/admin";

const T = ADMIN_COPY.twoFactor;

export const metadata = { title: T.title, robots: { index: false, follow: false } };

export default async function AdminAuthPage() {
  const admin = await requireAdmin({ twoFactor: false });
  if (await hasAdminSession(admin.id)) redirect("/admin");
  const enabled = await twoFactorEnabled(admin.id);
  const setup = enabled ? null : await setupInfo(admin.id, admin.email ?? admin.id);

  return (
    <div className="mx-auto w-full max-w-md px-4 pb-16 pt-10">
      <Card className="space-y-4 p-6">
        <h1 className="text-xl font-bold tracking-tight">{setup ? T.setupTitle : T.verifyTitle}</h1>
        <p className="text-sm text-muted">{setup ? T.setupBody : T.verifyBody}</p>
        {setup && (
          <div className="space-y-2 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL generated on the server */}
            <img src={setup.qrDataUrl} alt="" width={220} height={220} className="mx-auto rounded-lg bg-white p-2" />
            <p className="text-xs text-muted">{T.manual}</p>
            <p className="break-all font-mono text-sm">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</p>
          </div>
        )}
        <TwoFactorForm mode={setup ? "setup" : "verify"} />
        {!setup && <p className="text-xs text-faint">{T.expired}</p>}
      </Card>
    </div>
  );
}
