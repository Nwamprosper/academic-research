import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth-forms";
import { AuthFooter, AuthHeading } from "@/components/auth-layout";
import { AUTH_COPY } from "@/lib/copy";

export const metadata = { title: AUTH_COPY.forgotTitle };

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading title={AUTH_COPY.forgotTitle} subtitle={AUTH_COPY.forgotSubtitle} />
      <div className="mt-6">
        <ForgotPasswordForm />
      </div>
      <AuthFooter>
        <Link href="/login" className="font-semibold text-accent-ink hover:underline">{AUTH_COPY.backToSignIn}</Link>
      </AuthFooter>
    </>
  );
}
