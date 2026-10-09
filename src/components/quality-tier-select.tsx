"use client";

import { useState } from "react";
import { setQualityTierAction } from "@/lib/actions/quality";
import { ERROR_COPY } from "@/lib/copy/loading";
import { QUALITY_COPY } from "@/lib/copy/quality";
import type { QualityTier } from "@/lib/quality/tier";
import { cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const C = QUALITY_COPY.tier;
const LABEL: Record<QualityTier, string> = { standard: C.standard, priority: C.priority };

/**
 * "Quality level" on the project page. The work type picks a default; the app may suggest the other level from
 * the project's own wording, and the user decides. Same coin prices either way.
 */
export function QualityTierSelect({ projectId, value, suggestion }: { projectId: string; value: QualityTier; suggestion: QualityTier | null }) {
  const [current, setCurrent] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  function change(next: QualityTier) {
    if (next === current || pending) return;
    const previous = current;
    setCurrent(next);
    setError(null);
    startTransition(
      async () => {
        const result = await setQualityTierAction(projectId, next);
        if (!result.ok) {
          setCurrent(previous);
          setError(result.message);
        }
      },
      () => {
        setCurrent(previous);
        setError(ERROR_COPY.action);
      },
    );
  }

  const suggest = suggestion && suggestion !== current ? suggestion : null;
  return (
    <div className="relative flex flex-wrap items-center gap-2">
      <label htmlFor="project-quality-tier" className="sr-only">
        {C.label}
      </label>
      <select
        id="project-quality-tier"
        value={current}
        onChange={(e) => change(e.target.value as QualityTier)}
        disabled={pending}
        title={current === "priority" ? C.priorityHint : C.standardHint}
        className={cx(
          "h-9 max-w-[16rem] appearance-none truncate rounded-lg border border-line bg-surface px-3 text-sm text-ink transition-colors",
          "hover:border-line-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60",
        )}
      >
        <option value="standard">{LABEL.standard}</option>
        <option value="priority">{LABEL.priority}</option>
      </select>
      {suggest && (
        <span className="text-xs text-muted">
          {C.suggest(suggest)}{" "}
          <button type="button" onClick={() => change(suggest)} className="font-medium text-accent underline">
            {C.useSuggestion}
          </button>
        </span>
      )}
      {error && (
        <p role="alert" className="absolute right-0 top-full z-10 mt-1 w-56 rounded-lg bg-danger-bg px-2.5 py-1.5 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
