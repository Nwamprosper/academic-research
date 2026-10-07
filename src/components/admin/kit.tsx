import Link from "next/link";
import type { ReactNode } from "react";
import { ADMIN_COPY } from "@/lib/copy/admin";
import { RANGES, type RangeId } from "@/lib/admin/range";
import { DownloadIcon, XIcon } from "../icons";
import { buttonClass, cx } from "../ui";

const A = ADMIN_COPY;

/** Builds a link to the current admin page with some query parameters changed (`null` removes one). */
export function hrefWith(path: string, params: Record<string, string | undefined>, changes: Record<string, string | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "" && k !== "msg" && k !== "error") q.set(k, v);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

export function PageHeader({ title, body, actions }: { title: string; body?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {body && <p className="mt-1 max-w-2xl text-sm text-muted">{body}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function RangeTabs({ path, params, current }: { path: string; params: Record<string, string | undefined>; current: RangeId }) {
  return (
    <nav aria-label={A.range} className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1">
      {RANGES.map((r) => (
        <Link
          key={r.id}
          href={hrefWith(path, params, { range: r.id, page: null })}
          aria-current={r.id === current ? "page" : undefined}
          className={cx(
            "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
            r.id === current ? "bg-ink text-canvas" : "text-muted hover:bg-sunken hover:text-ink",
          )}
        >
          {r.label}
        </Link>
      ))}
    </nav>
  );
}

export function ExportLink({ href }: { href: string }) {
  return (
    <a href={href} className={buttonClass("secondary", "sm")}>
      <DownloadIcon className="size-3.5" />
      {A.exportCsv}
    </a>
  );
}

const toneClass = { neutral: "text-ink", good: "text-oa", bad: "text-danger", warn: "text-paywall" } as const;
export type Tone = keyof typeof toneClass;

export function StatCard({ label, value, hint, tone = "neutral", href }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; href?: string }) {
  const inner = (
    <>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={cx("mt-1 text-xl font-bold tabular-nums sm:text-2xl", toneClass[tone])}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </>
  );
  const cls = "block rounded-2xl border border-line bg-surface p-4 shadow-soft";
  return href ? (
    <Link href={href} className={cx(cls, "transition-colors hover:border-line-strong")}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

export function Panel({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5", className)}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-sm font-bold text-ink">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export type Column<T> = {
  label: string;
  cell: (row: T) => ReactNode;
  /** Shown as the card heading on phones. */
  primary?: boolean;
  align?: "right";
  hideOnMobile?: boolean;
};

/** A table on wider screens and a stack of cards on phones. */
export function DataTable<T>({ rows, columns, rowKey, rowHref, empty }: { rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string; rowHref?: (row: T) => string; empty?: string }) {
  if (rows.length === 0) return <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{empty ?? A.noData}</p>;
  const primary = columns.find((c) => c.primary) ?? columns[0];
  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-sunken/40 text-xs text-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.label} scope="col" className={cx("whitespace-nowrap px-3 py-2 font-semibold", c.align === "right" && "text-right")}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="align-top hover:bg-sunken/30">
                {columns.map((c, i) => (
                  <td key={c.label} className={cx("px-3 py-2.5", c.align === "right" && "text-right tabular-nums")}>
                    {i === 0 && rowHref ? (
                      <Link href={rowHref(row)} scroll={false} className="font-medium text-ink hover:underline">
                        {c.cell(row)}
                      </Link>
                    ) : (
                      c.cell(row)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2 md:hidden">
        {rows.map((row) => {
          const body = (
            <>
              <div className="font-semibold text-ink">{primary.cell(row)}</div>
              <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                {columns
                  .filter((c) => c !== primary && !c.hideOnMobile)
                  .map((c) => (
                    <div key={c.label} className="min-w-0">
                      <dt className="text-faint">{c.label}</dt>
                      <dd className="truncate text-ink">{c.cell(row)}</dd>
                    </div>
                  ))}
              </dl>
            </>
          );
          return (
            <li key={rowKey(row)} className="rounded-xl border border-line bg-surface p-3 text-sm">
              {rowHref ? (
                <Link href={rowHref(row)} scroll={false} className="block">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Detail panel opened with `?open=<id>`; closing is a plain link, so it works without JavaScript. */
export function Drawer({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <Link href={closeHref} scroll={false} aria-label={A.close} className="absolute inset-0 bg-black/30" />
      <aside role="dialog" aria-modal="true" aria-label={title} className="relative flex h-full w-full max-w-xl flex-col bg-canvas shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="min-w-0 truncate text-base font-bold text-ink">{title}</h2>
          <Link href={closeHref} scroll={false} aria-label={A.close} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink">
            <XIcon className="size-4" />
          </Link>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto p-4">{children}</div>
      </aside>
    </div>
  );
}

export function DetailList({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="break-words font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Pager({ path, params, page, hasNext }: { path: string; params: Record<string, string | undefined>; page: number; hasNext: boolean }) {
  if (page <= 1 && !hasNext) return null;
  return (
    <div className="mt-3 flex justify-between gap-2">
      {page > 1 ? (
        <Link href={hrefWith(path, params, { page: String(page - 1) })} className={buttonClass("secondary", "sm")}>
          {A.previous}
        </Link>
      ) : (
        <span />
      )}
      {hasNext && (
        <Link href={hrefWith(path, params, { page: String(page + 1) })} className={buttonClass("secondary", "sm")}>
          {A.next}
        </Link>
      )}
    </div>
  );
}

export function FilterTabs({ path, params, name, current, options }: { path: string; params: Record<string, string | undefined>; name: string; current: string; options: { id: string; label: string }[] }) {
  return (
    <nav className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <Link
          key={o.id}
          href={hrefWith(path, params, { [name]: o.id || null, page: null })}
          aria-current={o.id === current ? "page" : undefined}
          className={cx(
            "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
            o.id === current ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
          )}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

const statusTone: Record<string, string> = {
  paid: "bg-oa-bg text-oa",
  ok: "bg-oa-bg text-oa",
  active: "bg-oa-bg text-oa",
  resolved: "bg-oa-bg text-oa",
  applied: "bg-oa-bg text-oa",
  pending: "bg-paywall-bg text-paywall",
  waiting: "bg-paywall-bg text-paywall",
  scheduled: "bg-paywall-bg text-paywall",
  review: "bg-paywall-bg text-paywall",
  snoozed: "bg-sunken text-muted",
  open: "bg-paywall-bg text-paywall",
  new: "bg-accent-soft text-accent-ink",
  in_progress: "bg-accent-soft text-accent-ink",
  failed: "bg-danger-bg text-danger",
  refunded: "bg-sunken text-muted",
  suspended: "bg-danger-bg text-danger",
  critical: "bg-danger-bg text-danger",
  high: "bg-danger-bg text-danger",
  warning: "bg-paywall-bg text-paywall",
  medium: "bg-paywall-bg text-paywall",
  low: "bg-oa-bg text-oa",
};

export function StatusPill({ status, label }: { status: string; label?: string }) {
  return (
    <span className={cx("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold", statusTone[status] ?? "bg-sunken text-muted")}>
      {label ?? status.replace(/_/g, " ")}
    </span>
  );
}
