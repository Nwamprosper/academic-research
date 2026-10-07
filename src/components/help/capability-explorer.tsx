"use client";

import { useState } from "react";
import { cx } from "@/components/ui";

type Capability = { id: string; title: string; items: string[] };

/** Tabs on wide screens, an accordion on phones. */
export function CapabilityExplorer({ capabilities }: { capabilities: Capability[] }) {
  const [active, setActive] = useState(capabilities[0]?.id);
  const current = capabilities.find((c) => c.id === active) ?? capabilities[0];

  return (
    <div>
      <div className="hidden sm:block">
        <div role="tablist" className="flex flex-wrap gap-1.5">
          {capabilities.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={c.id === current?.id}
              onClick={() => setActive(c.id)}
              className={cx(
                "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                c.id === current?.id ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-muted hover:text-ink",
              )}
            >
              {c.title}
            </button>
          ))}
        </div>
        {current && (
          <ul role="tabpanel" className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink">
            {current.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="divide-y divide-line rounded-xl border border-line bg-surface sm:hidden">
        {capabilities.map((c) => (
          <details key={c.id} className="group px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-ink">
              {c.title}
              <span className="text-faint transition-transform group-open:rotate-45" aria-hidden>
                +
              </span>
            </summary>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
              {c.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </div>
  );
}
