import type { CSSProperties, ReactNode } from "react";
import { Skeleton } from "../loader";
import { cx } from "../ui";

export type CardTone = "indigo" | "teal" | "amber" | "rose" | "sky" | "violet";

const TONE_CLASS: Record<CardTone, string> = {
  indigo: "tone-indigo",
  teal: "tone-teal",
  amber: "tone-amber",
  rose: "tone-rose",
  sky: "tone-sky",
  violet: "tone-violet",
};

/**
 * Dashboard panel: translucent surface with a soft tint of its tone in the top corner. The frame renders
 * at once; only the body streams (wrap it in Suspense), so the card never moves when its data arrives.
 */
export function DashboardCard({
  id,
  tone,
  icon,
  title,
  subtitle,
  action,
  index = 0,
  className,
  header = true,
  children,
}: {
  id: string;
  tone: CardTone;
  icon?: ReactNode;
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  /** Position in the visual order, for the staggered entrance. */
  index?: number;
  className?: string;
  /** False when the body renders its own heading with id `${id}-title` (e.g. a tabbed card). */
  header?: boolean;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section
      aria-labelledby={headingId}
      style={{ "--i": index } as CSSProperties}
      className={cx("dash-card dash-enter relative flex min-w-0 flex-col rounded-2xl p-4 sm:p-6", TONE_CLASS[tone], className)}
    >
      {!header ? (
        children
      ) : (
        <>
      <header className="flex items-start gap-3">
        {icon && <span className="dash-icon grid size-9 shrink-0 place-items-center rounded-xl [&>svg]:size-[1.125rem]">{icon}</span>}
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id={headingId} className="text-base font-semibold leading-snug text-ink">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 hidden text-xs leading-relaxed text-muted sm:block">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className="mt-2 flex min-h-0 flex-1 flex-col sm:mt-4">{children}</div>
        </>
      )}
    </section>
  );
}

/** Placeholder lines for a card body while its data streams in. */
export function CardBodySkeleton({ rows = 4, pills = false }: { rows?: number; pills?: boolean }) {
  if (pills) {
    return (
      <div aria-hidden="true">
        <div className="flex gap-2">
          {[16, 20, 14, 18].map((w) => (
            <Skeleton key={w} className="h-8 shrink-0 rounded-full" style={{ width: `${w / 4}rem` }} />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {[34, 26, 40, 30, 22].map((w) => (
            <Skeleton key={w} className="h-9 rounded-full" style={{ width: `${w / 4}rem` }} />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="space-y-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i}>
          <Skeleton className="h-4" style={{ width: `${88 - ((i * 17) % 30)}%` }} />
          <Skeleton className="mt-2 h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

/** Neutral message when a source has nothing to show or failed. */
export function CardMessage({ children }: { children: ReactNode }) {
  return <p className="dash-fade my-auto py-4 text-sm leading-relaxed text-muted">{children}</p>;
}
