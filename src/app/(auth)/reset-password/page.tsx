import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth-forms";
import { AuthFooter, AuthHeading } from "@/components/auth-layout";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;

  return (
    <>
      <AuthHeading title="Choose a new password" />
      <div className="mt-8">
        {token ? (
          <ResetPasswordForm token={token} />
        ) : (
          <p className="text-sm text-muted">This reset link is missing its token. Request a new link.</p>
        )}
      </div>
      <AuthFooter>
        <Link href="/forgot-password" className="font-semibold text-accent-ink hover:underline">Request a new link</Link>
      </AuthFooter>
    </>
  );
}
