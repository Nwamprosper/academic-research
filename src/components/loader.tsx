import type { CSSProperties, ReactNode } from "react";
import { LOADING_COPY } from "@/lib/copy/loading";
import "./loader.css";

function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

const PAGE = "M12 4.6C14.4 3.1 17.4 2.8 21 3.5V15.1C17.4 14.4 14.4 14.7 12 16.2";
const PAGE_LEFT = "M12 4.6C9.6 3.1 6.6 2.8 3 3.5V15.1C6.6 14.4 9.6 14.7 12 16.2";
const LEAF = "M12 4.6C14.2 3.4 16.9 3.1 20 3.7V14.7C16.9 14.1 14.2 14.5 12 15.6Z";

export type LoaderSize = "button" | "inline" | "page";

/** The mini open book on its own (decorative): one page turning. Sized in em unless `size` is given; coloured with currentColor. */
export function LoaderGlyph({ className, size }: { className?: string; size?: LoaderSize }) {
  return (
    <svg viewBox="0 0 24 19" className={cx("loader-glyph", size && `loader-size-${size}`, className)} aria-hidden="true" focusable="false">
      <path d={PAGE_LEFT} className="loader-book" />
      <path d={PAGE} className="loader-book" />
      <path d="M12 4.6V16.2" className="loader-book loader-spine" />
      <path d={LEAF} className="loader-leaf" />
    </svg>
  );
}

/**
 * Loading indicator.
 * - `inline`: inside buttons and text; the label is visually hidden unless `showLabel`.
 * - `block`: centred in a panel with a visible label.
 * `silent` drops the live region when another element already announces the state.
 */
export function Loader({
  variant = "inline",
  label = LOADING_COPY.default,
  showLabel = variant === "block",
  silent = false,
  className,
}: {
  variant?: "inline" | "block";
  label?: string;
  showLabel?: boolean;
  silent?: boolean;
  className?: string;
}) {
  const live = silent ? { "aria-hidden": true as const } : { role: "status", "aria-live": "polite" as const };
  const text = showLabel ? <span>{label}</span> : silent ? null : <span className="sr-only">{label}</span>;

  if (variant === "block") {
    return (
      <div {...live} className={cx("flex flex-col items-center justify-center gap-2.5 py-8 text-sm text-muted", className)}>
        <LoaderGlyph size="page" className="text-accent" />
        {text}
      </div>
    );
  }
  return (
    <span {...live} className={cx("inline-flex items-center gap-2", className)}>
      <LoaderGlyph />
      {text}
    </span>
  );
}

/** Shimmering placeholder block for route skeletons. */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cx("skeleton", className)} style={style} />;
}

/** Wraps a route skeleton: one polite announcement, the skeleton itself is hidden from assistive technology. */
export function PageLoader({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={cx("loader-page", className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** Small visible "Opening…" line used inside route skeletons. */
export function LoadingLine({ label, className }: { label: string; className?: string }) {
  return (
    <p className={cx("flex items-center gap-2 text-xs font-medium text-muted", className)}>
      <LoaderGlyph className="text-sm text-accent" />
      {label}
    </p>
  );
}
