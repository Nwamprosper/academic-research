"use client";

import { useState } from "react";
import { setWorkTypeAction } from "@/lib/actions/work-type";
import { workTypeUpgradeMessage } from "@/lib/billing/locks";
import { ERROR_COPY } from "@/lib/copy/loading";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { isGuidedWorkType, isMaterialsFirst, RESEARCH_WORK_TYPES, type WorkType } from "@/lib/work-types";
import { HelpHint } from "./help/help-hint";
import { ChevronDownIcon } from "./icons";
import { Loader } from "./loader";
import { cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";
import { useUpgradePrompt } from "./upgrade-prompt";

/**
 * Compact "Work type" on the project page. Research projects can switch between the research types;
 * IT reports and presentations show their type only (they have their own guided page).
 */
export function WorkTypeSelect({ projectId, value, lockedTypes = [] }: { projectId: string; value: WorkType; lockedTypes?: WorkType[] }) {
  const [current, setCurrent] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();
  const { openUpgrade } = useUpgradePrompt();

  if (isGuidedWorkType(value) || isMaterialsFirst(value)) {
    return (
      <span className="inline-flex h-9 items-center rounded-lg px-2.5 text-sm text-muted">
        <span className="sr-only">{WORK_TYPE_COPY.projectLabel}: </span>
        {WORK_TYPE_COPY.labels[value]}
      </span>
    );
  }

  function change(next: WorkType) {
    if (lockedTypes.includes(next)) {
      openUpgrade({ reason: "NEED_UPGRADE", message: workTypeUpgradeMessage(next) });
      return;
    }
    const previous = current;
    setCurrent(next);
    setError(null);
    startTransition(async () => {
      const result = await setWorkTypeAction(projectId, next);
      if (!result.ok) {
        setCurrent(previous);
        setError(result.message);
      }
    }, () => {
      setCurrent(previous);
      setError(ERROR_COPY.action);
    });
  }

  return (
    <div className="relative flex items-center gap-1.5">
      <label htmlFor="project-work-type" className="sr-only">
        {WORK_TYPE_COPY.projectLabel}
      </label>
      <div className="relative">
        <select
          id="project-work-type"
          value={current}
          onChange={(e) => change(e.target.value as WorkType)}
          disabled={pending}
          title={WORK_TYPE_COPY.projectLabel}
          aria-describedby={error ? "project-work-type-error" : undefined}
          className={cx(
            "h-9 max-w-[14rem] appearance-none truncate rounded-lg border border-line bg-surface pl-3 pr-8 text-sm text-ink transition-colors",
            "hover:border-line-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60",
          )}
        >
          {(RESEARCH_WORK_TYPES.includes(value) ? RESEARCH_WORK_TYPES : [value, ...RESEARCH_WORK_TYPES]).map((type) => (
            <option key={type} value={type}>
              {lockedTypes.includes(type) && type !== current ? WORK_TYPE_COPY.lockedOption(WORK_TYPE_COPY.labels[type]) : WORK_TYPE_COPY.labels[type]}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute inset-y-0 right-2.5 grid place-items-center text-faint">
          {pending ? <Loader silent className="text-xs" /> : <ChevronDownIcon className="size-4" />}
        </span>
      </div>
      <HelpHint slug="choose-writing-type" />
      {error && (
        <p id="project-work-type-error" role="alert" className="absolute right-0 top-full z-10 mt-1 w-56 rounded-lg bg-danger-bg px-2.5 py-1.5 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
