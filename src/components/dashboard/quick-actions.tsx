"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { requestHomeWorkType } from "@/lib/home-events";
import type { WorkType } from "@/lib/work-types";
import { ArrowRightIcon, BriefcaseIcon, LockIcon, PresentationIcon, SearchIcon } from "../icons";
import { useUpgradePrompt } from "../upgrade-prompt";

const C = DASHBOARD_COPY.quick;

const rowClass =
  "group flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-line-strong hover:bg-sunken/60";

function Row({ icon, title, hint, trailing }: { icon: ReactNode; title: string; hint: string; trailing?: ReactNode }) {
  return (
    <>
      <span className="dash-icon grid size-8 shrink-0 place-items-center rounded-lg [&>svg]:size-4">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-snug text-ink">{title}</span>
        <span className="block truncate text-xs text-muted">{hint}</span>
      </span>
      {trailing ?? <ArrowRightIcon className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" />}
    </>
  );
}

/** Shortcuts: guided work types switch the home search (locked plans open the upgrade screen). */
export function QuickActions({ lockedTypes, latest }: { lockedTypes: WorkType[]; latest: { id: string; title: string } | null }) {
  const { openUpgrade } = useUpgradePrompt();

  function start(type: WorkType) {
    if (lockedTypes.includes(type)) openUpgrade({ reason: "NEED_UPGRADE" });
    else requestHomeWorkType(type);
  }

  const lock = (type: WorkType) => (lockedTypes.includes(type) ? <LockIcon className="size-4 shrink-0 text-faint" /> : undefined);

  return (
    <ul className="grid gap-2 md:grid-cols-3 xl:grid-cols-1">
      <li>
        <button type="button" onClick={() => start("it-report")} className={rowClass}>
          <Row icon={<BriefcaseIcon />} title={C.itReport} hint={C.itReportHint} trailing={lock("it-report")} />
        </button>
      </li>
      <li>
        <button type="button" onClick={() => start("presentation")} className={rowClass}>
          <Row icon={<PresentationIcon />} title={C.presentation} hint={C.presentationHint} trailing={lock("presentation")} />
        </button>
      </li>
      <li>
        {latest ? (
          <Link href={`/projects/${latest.id}`} className={rowClass}>
            <Row icon={<ArrowRightIcon />} title={C.continue} hint={latest.title} />
          </Link>
        ) : (
          <button type="button" onClick={() => requestHomeWorkType("general")} className={rowClass}>
            <Row icon={<SearchIcon />} title={C.continueEmpty} hint={C.continueEmptyHint} />
          </button>
        )}
      </li>
    </ul>
  );
}
