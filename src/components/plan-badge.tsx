import { planName } from "@/lib/copy/plans";
import { cx } from "./ui";

/** Tones per plan: Free neutral, Student accent, Pro gold (the coin colours). */
const TONE: Record<string, string> = {
  free: "bg-sunken text-muted ring-line",
  student: "bg-accent-soft text-accent-ink ring-accent/25",
  pro: "bg-coin-tint text-coin-ink ring-coin-gold-deep/40",
};

/** Small plan label ("Free", "Student", "Pro"), used by the account menu and the account page. */
export function PlanBadge({ plan, className }: { plan: string; className?: string }) {
  return (
    <span
      data-plan={plan}
      className={cx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold leading-tight ring-1 ring-inset",
        TONE[plan] ?? TONE.free,
        className,
      )}
    >
      {planName(plan)}
    </span>
  );
}
