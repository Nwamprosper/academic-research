import Link from "next/link";
import { redirect } from "next/navigation";
import { EmailDivider, LoginForm, SocialButtons } from "@/components/auth-forms";
import { AuthFooter, AuthHeading, AuthTabs } from "@/components/auth-layout";
import { FormMessage } from "@/components/ui";
import { AUTH_COPY } from "@/lib/copy";
import { providerAvailability } from "@/lib/oauth";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: AUTH_COPY.signIn };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; reset?: string; error?: string }>;
}) {
  if (await getCurrentUser()) redirect("/");
  const { callbackUrl, reset, error } = await searchParams;
  const oauthError = error ? (AUTH_COPY.oauthErrors[error] ?? AUTH_COPY.oauthFallback) : undefined;

  return (
    <>
      <AuthTabs active="login" />
      <div className="mt-6">
        <AuthHeading title={AUTH_COPY.loginTitle} subtitle={AUTH_COPY.loginSubtitle} />
      </div>
      {oauthError && (
        <div className="mt-5">
          <FormMessage error={oauthError} />
        </div>
      )}
      <div className="mt-6">
        <SocialButtons available={providerAvailability()} callbackUrl={callbackUrl} />
      </div>
      <EmailDivider />
      <LoginForm
        callbackUrl={callbackUrl}
        notice={reset ? AUTH_COPY.passwordUpdated : undefined}
      />
      <AuthFooter>
        {AUTH_COPY.newHere}{" "}
        <Link href="/register" className="font-semibold text-accent-ink hover:underline">{AUTH_COPY.createAccount}</Link>
      </AuthFooter>
    </>
  );
}
