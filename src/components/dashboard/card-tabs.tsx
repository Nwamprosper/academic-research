"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../ui";

export type CardTab = { id: string; label: string; content: ReactNode };

/** Segmented tabs, styled for a card header. */
export function TabSwitch({
  tabs,
  active,
  onChange,
  label,
  idFor,
}: {
  tabs: { id: string; label: string }[];
  active: string;
  onChange: (id: string) => void;
  label: string;
  idFor: (id: string) => { tab: string; panel: string };
}) {
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.id === active);
    const next = tabs[(i + step + tabs.length) % tabs.length];
    onChange(next.id);
    document.getElementById(idFor(next.id).tab)?.focus();
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKey} className="inline-flex shrink-0 rounded-full bg-sunken/70 p-0.5">
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            id={idFor(t.id).tab}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={idFor(t.id).panel}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cx(
              "rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              on ? "bg-surface text-accent-ink shadow-sm" : "text-muted hover:text-ink",
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Card body with its title and tabs on one row; every panel is rendered on the server and only shown or
 * hidden here. Use inside a `DashboardCard` with `header={false}`.
 */
export function CardTabs({ title, headingId, tabs, label }: { title: string; headingId: string; tabs: CardTab[]; label: string }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const baseId = useId();
  const idFor = (id: string) => ({ tab: `${baseId}-tab-${id}`, panel: `${baseId}-panel-${id}` });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold leading-snug text-ink">
          {title}
        </h2>
        <TabSwitch tabs={tabs} active={active} onChange={setActive} label={label} idFor={idFor} />
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          id={idFor(t.id).panel}
          role="tabpanel"
          aria-labelledby={idFor(t.id).tab}
          hidden={t.id !== active}
          className="dash-fade mt-4 flex min-h-0 flex-1 flex-col"
        >
          {t.content}
        </div>
      ))}
    </div>
  );
}
