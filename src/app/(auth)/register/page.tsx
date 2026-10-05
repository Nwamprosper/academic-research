import { redirect } from "next/navigation";
import { RegisterForm, SocialButtons } from "@/components/auth-forms";
import { AuthHeading } from "@/components/auth-layout";
import { AUTH_COPY } from "@/lib/copy";
import { providerAvailability } from "@/lib/oauth";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: AUTH_COPY.registerTitle };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <>
      <AuthHeading title={AUTH_COPY.registerTitle} subtitle={AUTH_COPY.registerSubtitle} />
      <div className="mt-6">
        <RegisterForm />
      </div>
      <div className="mt-6 border-t border-line pt-5">
        <SocialButtons available={providerAvailability()} />
      </div>
    </>
  );
}
