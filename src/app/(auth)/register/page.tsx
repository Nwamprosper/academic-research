import Link from "next/link";
import { redirect } from "next/navigation";
import { EmailDivider, RegisterForm, SocialButtons } from "@/components/auth-forms";
import { AuthFooter, AuthHeading, AuthTabs } from "@/components/auth-layout";
import { AUTH_COPY } from "@/lib/copy";
import { providerAvailability } from "@/lib/oauth";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: AUTH_COPY.registerTitle };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <>
      <AuthTabs active="register" />
      <div className="mt-6">
        <AuthHeading title={AUTH_COPY.registerTitle} subtitle={AUTH_COPY.registerSubtitle} />
      </div>
      <div className="mt-6">
        <SocialButtons available={providerAvailability()} />
      </div>
      <EmailDivider />
      <RegisterForm />
      <AuthFooter>
        {AUTH_COPY.haveAccount}{" "}
        <Link href="/login" className="font-semibold text-accent-ink hover:underline">{AUTH_COPY.signIn}</Link>
      </AuthFooter>
    </>
  );
}
