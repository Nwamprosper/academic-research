"use client";

import { COST_COPY } from "@/lib/copy/cost";
import type { FullDocumentOffer } from "@/lib/full-document/types";
import { OutputList, type OutputItem } from "./project-outputs";
import { StickyActionBar } from "./ui/sticky-action-bar";
import { Card, cx } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

const O = COST_COPY.overview;

/**
 * The project hub's top section: Overview, Sources, Files and Versions jump links, the chapter timeline
 * (read from the project's template) and the one primary action with its cost.
 */
export function ProjectOverview({
  projectId,
  chapters,
  outputs,
  offer,
  coins,
  hasFiles,
  hasSources,
  stickyAction,
}: {
  projectId: string;
  chapters: string[];
  outputs: OutputItem[];
  offer: FullDocumentOffer | null;
  /** Coins left; at zero the action becomes Top up. */
  coins: number | null;
  hasFiles: boolean;
  hasSources: boolean;
  stickyAction: boolean;
}) {
  const { openUpgrade } = useUpgradePrompt();
  const tabs = [
    { id: "overview", label: O.tabs.overview },
    ...(hasSources ? [{ id: "sources", label: O.tabs.sources }] : []),
    ...(hasFiles ? [{ id: "files", label: O.tabs.files }] : []),
    { id: "versions", label: O.tabs.versions },
  ];
  return (
    <section id="overview" aria-label={O.label} className="mt-4 scroll-mt-20 space-y-4">
      <nav aria-label={O.sectionsLabel} className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {tabs.map((tab, i) => (
          <a
            key={tab.id}
            href={`#${tab.id}`}
            className={cx(
              "inline-flex min-h-11 shrink-0 items-center rounded-lg px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              i === 0 ? "bg-accent-soft text-accent-ink" : "text-muted hover:bg-sunken hover:text-ink",
            )}
          >
            {tab.label}
          </a>
        ))}
      </nav>

      <div className={cx("space-y-4", chapters.length > 0 && "lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0")}>
      {chapters.length > 0 && (
        <Card>
          <h2 className="font-display text-[length:var(--text-h3)] font-semibold leading-[var(--text-h3-leading)] text-ink">{O.chaptersTitle}</h2>
          <p className="mt-0.5 text-xs text-muted">{O.chaptersNote}</p>
          <ol className="mt-3 space-y-1">
            {chapters.map((title, i) => (
              <li key={`${i}-${title}`} className="flex items-start gap-3 text-sm">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-sunken text-xs font-bold tabular-nums text-muted">{i + 1}</span>
                <span className="min-w-0 py-0.5 text-ink">{title}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="space-y-4">
      {offer && (
        <StickyActionBar
          label={offer.label}
          cost={offer.note}
          href={offer.upgrade ? undefined : offer.href}
          onClick={offer.upgrade ? () => openUpgrade({ reason: "NEED_UPGRADE", message: offer.upgradeMessage }) : undefined}
          zeroBalance={coins !== null && coins <= 0 && !offer.upgrade}
          sticky={stickyAction}
        />
      )}

      <section id="versions" aria-labelledby="versions-title" className="scroll-mt-20">
        <h2 id="versions-title" className="mb-2 text-sm font-semibold text-ink">
          {O.versionsTitle}
          {outputs.length > 0 && <span className="ml-2 font-normal text-faint">{O.documents(outputs.length)}</span>}
        </h2>
        {outputs.length > 0 ? <OutputList projectId={projectId} outputs={outputs.slice(0, 5)} /> : <p className="text-sm text-muted">{O.versionsEmpty}</p>}
      </section>
      </div>
      </div>
    </section>
  );
}
