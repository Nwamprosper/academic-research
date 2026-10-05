import { redirect } from "next/navigation";
import { LoginForm, SocialButtons } from "@/components/auth-forms";
import { AuthHeading } from "@/components/auth-layout";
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
      <AuthHeading title={AUTH_COPY.loginTitle} subtitle={AUTH_COPY.loginSubtitle} />
      {oauthError && (
        <div className="mt-5">
          <FormMessage error={oauthError} />
        </div>
      )}
      <div className="mt-6">
        <LoginForm callbackUrl={callbackUrl} notice={reset ? AUTH_COPY.passwordUpdated : undefined} />
      </div>
      <div className="mt-6 border-t border-line pt-5">
        <SocialButtons available={providerAvailability()} callbackUrl={callbackUrl} />
      </div>
    </>
  );
}
