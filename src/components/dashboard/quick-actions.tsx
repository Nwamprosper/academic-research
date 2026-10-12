"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { workTypeUpgradeMessage } from "@/lib/billing/locks";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { requestHomeWorkType } from "@/lib/home-events";
import type { WorkType } from "@/lib/work-types";
import { BriefcaseIcon, ChevronRightIcon, LockIcon, PencilIcon, PlayIcon, PresentationIcon, SearchIcon } from "../icons";
import { useUpgradePrompt } from "../upgrade-prompt";

const C = DASHBOARD_COPY.quick;

const chipClass =
  "inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 text-sm font-medium text-ink shadow-[0_1px_0_var(--card-line)] transition hover:border-accent/50 hover:bg-accent-soft hover:text-accent-ink active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:active:scale-100 [&>svg]:size-4 [&>svg]:shrink-0";

const tileClass =
  "flex h-14 w-full items-center gap-3 rounded-2xl border border-line bg-surface/80 px-4 text-left text-[0.9375rem] font-medium text-ink transition hover:border-accent/50 hover:bg-accent-soft active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:active:scale-100 [&>svg]:size-5 [&>svg]:shrink-0";

function Chip({ icon, label, locked }: { icon: ReactNode; label: string; locked?: boolean }) {
  return (
    <>
      {icon}
      <span>{label}</span>
      {locked && (
        <>
          <LockIcon className="text-faint" />
          <span className="sr-only">({C.locked})</span>
        </>
      )}
    </>
  );
}

function Tile({ icon, label, locked }: { icon: ReactNode; label: string; locked?: boolean }) {
  return (
    <>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {locked && (
        <>
          <LockIcon className="!size-4 text-faint" />
          <span className="sr-only">({C.locked})</span>
        </>
      )}
    </>
  );
}

type Latest = { id: string; title: string; meta: string } | null;

/**
 * Shortcuts under the home search: guided work types switch the search (locked ones open the upgrade screen).
 * A "Continue latest project" card at every size; wide screens get a row of chips, phones get tiles.
 */
export function QuickActions({ lockedTypes, latest }: { lockedTypes: WorkType[]; latest: Latest }) {
  const { openUpgrade } = useUpgradePrompt();
  const itLocked = lockedTypes.includes("it-report");
  const slidesLocked = lockedTypes.includes("presentation");

  function start(type: WorkType) {
    if (lockedTypes.includes(type)) openUpgrade({ reason: "NEED_UPGRADE", message: workTypeUpgradeMessage(type) });
    else requestHomeWorkType(type);
  }

  return (
    <>
      <div className="space-y-3">
        {latest && (
          <Link
            href={`/projects/${latest.id}`}
            className="group flex items-center gap-4 rounded-2xl border border-accent/20 bg-accent-soft px-4 py-4 transition hover:border-accent/40 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:active:scale-100"
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-canvas/70 text-accent-ink">
              <PlayIcon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-accent-ink">{C.continue}</span>
              <span className="block truncate font-semibold text-ink">{latest.title}</span>
              <span className="block truncate text-sm text-muted">{latest.meta}</span>
            </span>
            <ChevronRightIcon className="size-5 shrink-0 text-accent-ink transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
        <ul aria-label={C.title} className="grid grid-cols-2 gap-3 sm:hidden">
          <li className="col-span-2">
            <Link href="/write" className={tileClass} title={C.writeHint}>
              <Tile icon={<PencilIcon />} label={C.write} />
            </Link>
          </li>
          <li>
            <button type="button" onClick={() => start("it-report")} className={tileClass} title={C.itReportHint}>
              <Tile icon={<BriefcaseIcon />} label={C.itReportShort} locked={itLocked} />
            </button>
          </li>
          <li>
            <button type="button" onClick={() => start("presentation")} className={tileClass} title={C.presentationHint}>
              <Tile icon={<PresentationIcon />} label={C.presentationShort} locked={slidesLocked} />
            </button>
          </li>
        </ul>
      </div>

      <ul aria-label={C.title} className="mt-3 hidden flex-wrap justify-center gap-2 sm:flex">
        <li>
          <Link href="/write" className={chipClass} title={C.writeHint}>
            <Chip icon={<PencilIcon />} label={C.write} />
          </Link>
        </li>
        <li>
          <button type="button" onClick={() => start("it-report")} className={chipClass} title={C.itReportHint}>
            <Chip icon={<BriefcaseIcon />} label={C.itReport} locked={itLocked} />
          </button>
        </li>
        <li>
          <button type="button" onClick={() => start("presentation")} className={chipClass} title={C.presentationHint}>
            <Chip icon={<PresentationIcon />} label={C.presentation} locked={slidesLocked} />
          </button>
        </li>
        {!latest && (
          <li>
            <button type="button" onClick={() => requestHomeWorkType("general")} className={chipClass} title={C.continueEmptyHint}>
              <Chip icon={<SearchIcon />} label={C.continueEmpty} />
            </button>
          </li>
        )}
      </ul>
    </>
  );
}
