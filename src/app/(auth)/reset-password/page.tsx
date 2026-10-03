import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth-forms";
import { AuthFooter, AuthHeading } from "@/components/auth-layout";
import { AUTH_COPY } from "@/lib/copy";

export const metadata = { title: AUTH_COPY.resetTitle };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;

  return (
    <>
      <AuthHeading title={AUTH_COPY.resetTitle} />
      <div className="mt-8">
        {token ? (
          <ResetPasswordForm token={token} />
        ) : (
          <p className="text-sm text-muted">{AUTH_COPY.resetMissingToken}</p>
        )}
      </div>
      <AuthFooter>
        <Link href="/forgot-password" className="font-semibold text-accent-ink hover:underline">{AUTH_COPY.requestNewLink}</Link>
      </AuthFooter>
    </>
  );
}
