import Link from "next/link";
import { AuthHeading } from "@/components/auth-layout";
import { buttonClass, FormMessage } from "@/components/ui";
import { verifyEmailToken } from "@/lib/auth/verification";
import { VERIFY_EMAIL_COPY } from "@/lib/copy/verify-email";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: VERIFY_EMAIL_COPY.pageTitle };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const verified = token ? await verifyEmailToken(token) : false;
  const user = await getCurrentUser();

  return (
    <>
      <AuthHeading title={VERIFY_EMAIL_COPY.pageTitle} />
      <div className="mt-8 space-y-6">
        {verified ? (
          <FormMessage message={VERIFY_EMAIL_COPY.verified} />
        ) : (
          <FormMessage error={token ? VERIFY_EMAIL_COPY.invalid : VERIFY_EMAIL_COPY.missingToken} />
        )}
        <Link href={user ? "/" : "/login"} className={buttonClass("primary", "lg", "w-full")}>
          {user ? VERIFY_EMAIL_COPY.continue : VERIFY_EMAIL_COPY.signIn}
        </Link>
      </div>
    </>
  );
}
