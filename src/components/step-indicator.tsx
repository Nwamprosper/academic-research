import { PROJECT_COPY } from "@/lib/copy";
import { CheckIcon } from "./icons";
import { cx } from "./ui";

/** "1 Pick papers · 2 Choose output · 3 Review and export"; `current` is 1-based. */
export function StepIndicator({ current, className }: { current: 1 | 2 | 3; className?: string }) {
  return (
    <ol aria-label={PROJECT_COPY.stepsLabel} className={cx("flex flex-wrap items-center gap-x-2 gap-y-2 text-sm", className)}>
      <li aria-hidden="true" className="basis-full text-xs font-semibold text-faint">
        {PROJECT_COPY.stepOf(current, PROJECT_COPY.steps.length)}
      </li>
      {PROJECT_COPY.steps.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={active ? "step" : undefined}>
            {i > 0 && <span className={cx("h-px w-5 sm:w-8", done || active ? "bg-accent/60" : "bg-line-strong")} aria-hidden="true" />}
            <span
              className={cx(
                "grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums transition-colors",
                done ? "bg-accent text-on-accent" : active ? "bg-accent text-on-accent ring-4 ring-accent/20" : "bg-sunken text-faint",
              )}
              aria-hidden="true"
            >
              {done ? <CheckIcon className="size-3.5" strokeWidth={2.6} /> : n}
            </span>
            <span className={cx("font-medium", active ? "text-ink" : done ? "text-muted" : "text-faint")}>
              {label}
              <span className="sr-only">{done ? ` (${PROJECT_COPY.stepDone})` : active ? ` (${PROJECT_COPY.stepCurrent})` : ""}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
