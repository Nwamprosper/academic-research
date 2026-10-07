import Link from "next/link";
import { HELP_COPY } from "@/lib/copy/help";
import { isEnabled } from "@/lib/flags";

/** One plain line on the writing screens, shown only while the "integrityReminder" switch is on. */
export async function IntegrityReminder() {
  if (!(await isEnabled("integrityReminder").catch(() => false))) return null;
  return (
    <p className="mx-auto w-full max-w-3xl px-4 pt-3 text-xs text-muted sm:px-6">
      {HELP_COPY.integrity}{" "}
      <Link href="/terms#acceptable-use" className="text-accent-ink hover:underline">
        {HELP_COPY.integrityLink}
      </Link>
    </p>
  );
}
