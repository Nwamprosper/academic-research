import Link from "next/link";
import { redirect } from "next/navigation";
import { EmailDivider, RegisterForm, SocialButtons } from "@/components/auth-forms";
import { AuthFooter, AuthHeading, AuthTabs } from "@/components/auth-layout";
import { providerAvailability } from "@/lib/oauth";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Create your account" };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <>
      <AuthTabs active="register" />
      <div className="mt-6">
        <AuthHeading title="Create your account" subtitle="Start your first research project in a minute." />
      </div>
      <div className="mt-6">
        <SocialButtons available={providerAvailability()} />
      </div>
      <EmailDivider />
      <RegisterForm />
      <AuthFooter>
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-accent-ink hover:underline">Sign in</Link>
      </AuthFooter>
    </>
  );
}
