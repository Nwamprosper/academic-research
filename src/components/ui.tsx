import type { ComponentProps, ReactNode } from "react";
import { LoaderGlyph } from "./loader";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

const buttonVariants = {
  primary: "bg-accent text-on-accent shadow-sm hover:bg-accent-hover enabled:active:bg-accent-pressed",
  inverse: "bg-ink text-canvas shadow-sm hover:opacity-90",
  secondary: "border border-line bg-surface text-ink hover:border-line-strong hover:bg-sunken enabled:active:bg-line",
  ghost: "text-muted hover:bg-sunken hover:text-ink enabled:active:bg-line",
  danger: "text-danger hover:bg-danger-bg",
};

const buttonSizes = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  lg: "h-11 px-5 text-sm",
  xl: "h-13 px-6 text-[0.9375rem]",
};

export type ButtonVariant = keyof typeof buttonVariants;
export type ButtonSize = keyof typeof buttonSizes;

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas enabled:active:scale-[0.98] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-progress",
    buttonVariants[variant],
    buttonSizes[size],
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  loading = false,
  disabled,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button className={buttonClass(variant, size, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <LoaderGlyph size="button" />}
      {children}
    </button>
  );
}

const fieldClass =
  "w-full rounded-lg border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-faint transition-colors hover:border-line-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cx(fieldClass, "h-10", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cx(fieldClass, "py-2.5", className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cx("mb-1.5 block text-xs font-semibold text-ink", className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("rounded-2xl border border-line bg-surface p-5 shadow-soft", className)} {...props} />;
}

const badgeTones = {
  neutral: "bg-sunken text-muted",
  oa: "bg-oa-bg text-oa",
  paywall: "bg-paywall-bg text-paywall",
  accent: "bg-accent-soft text-accent-ink",
};

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof badgeTones; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold",
        badgeTones[tone],
      )}
    >
      {children}
    </span>
  );
}

export function FormMessage({ error, message }: { error?: string; message?: string }) {
  if (error) {
    return <p className="rounded-lg bg-danger-bg px-3.5 py-2.5 text-sm text-danger" role="alert">{error}</p>;
  }
  if (message) {
    return <p className="rounded-lg bg-oa-bg px-3.5 py-2.5 text-sm text-oa" role="status">{message}</p>;
  }
  return null;
}

/** @deprecated Use `Loader` from `./loader`; kept so older imports render the same page-turn mark. */
export function Spinner({ className }: { className?: string }) {
  return <LoaderGlyph className={className} />;
}
