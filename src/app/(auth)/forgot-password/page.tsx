import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth-forms";
import { AuthFooter, AuthHeading } from "@/components/auth-layout";

export const metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading
        title="Reset your password"
        subtitle="Enter your account email and we'll send a link that's valid for one hour."
      />
      <div className="mt-8">
        <ForgotPasswordForm />
      </div>
      <AuthFooter>
        <Link href="/login" className="font-semibold text-accent-ink hover:underline">Back to sign in</Link>
      </AuthFooter>
    </>
  );
}
