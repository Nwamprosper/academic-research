import { redirect } from "next/navigation";

/** Shared helpers for admin form actions: they redirect back with `?msg=` or `?error=`. */
export function back(path: string, message: string, error = false): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}${error ? "error" : "msg"}=${encodeURIComponent(message)}`);
}

export function text(form: FormData, name: string, max = 2000): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function int(form: FormData, name: string): number {
  const n = Number(text(form, name));
  return Number.isFinite(n) ? Math.trunc(n) : Number.NaN;
}

/** The page to return to: a relative admin path from the form, or the fallback. */
export function returnTo(form: FormData, fallback: string): string {
  const to = text(form, "returnTo");
  return to.startsWith("/admin") && !to.startsWith("//") ? to : fallback;
}
