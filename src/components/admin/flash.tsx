import { FormMessage } from "@/components/ui";

/** The `msg` / `error` query parameter set by an admin action's redirect. */
export function AdminFlash({ msg, error }: { msg?: string; error?: string }) {
  if (!msg && !error) return null;
  return (
    <div className="mb-4">
      <FormMessage error={error} message={error ? undefined : msg} />
    </div>
  );
}

export type AdminSearchParams = Promise<{ msg?: string; error?: string; q?: string }>;
