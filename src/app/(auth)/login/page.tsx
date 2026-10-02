import Link from "next/link";
import { redirect } from "next/navigation";
import { EmailDivider, LoginForm, SocialButtons } from "@/components/auth-forms";
import { AuthFooter, AuthHeading, AuthTabs } from "@/components/auth-layout";
import { FormMessage } from "@/components/ui";
import { providerAvailability } from "@/lib/oauth";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Sign in" };

const OAUTH_ERRORS: Record<string, string> = {
  OAuthAccountNotLinked: "That email already has an account. Sign in with email and password instead.",
  AccessDenied: "Sign-in was cancelled or not allowed.",
  Configuration: "That sign-in option isn't set up correctly yet. Use email for now.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; reset?: string; error?: string }>;
}) {
  if (await getCurrentUser()) redirect("/");
  const { callbackUrl, reset, error } = await searchParams;
  const oauthError = error ? (OAUTH_ERRORS[error] ?? "Something went wrong signing in. Try again.") : undefined;

  return (
    <>
      <AuthTabs active="login" />
      <div className="mt-6">
        <AuthHeading title="Welcome back" subtitle="Sign in to pick up where you left off." />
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
        notice={reset ? "Your password was updated. Sign in with the new password." : undefined}
      />
      <AuthFooter>
        New here?{" "}
        <Link href="/register" className="font-semibold text-accent-ink hover:underline">Create an account</Link>
      </AuthFooter>
    </>
  );
}
