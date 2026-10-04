"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { workTypeUpgradeMessage } from "@/lib/billing/locks";
import { DASHBOARD_COPY } from "@/lib/copy/dashboard";
import { requestHomeWorkType } from "@/lib/home-events";
import type { WorkType } from "@/lib/work-types";
import { BriefcaseIcon, LockIcon, PlayIcon, PresentationIcon, SearchIcon } from "../icons";
import { useUpgradePrompt } from "../upgrade-prompt";

const C = DASHBOARD_COPY.quick;

const chipClass =
  "inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 text-sm font-medium text-ink shadow-[0_1px_0_var(--card-line)] transition hover:border-accent/50 hover:bg-accent-soft hover:text-accent-ink active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:active:scale-100 [&>svg]:size-4 [&>svg]:shrink-0";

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

/** Shortcut chips under the home search: guided work types switch the search (locked ones open the upgrade screen). */
export function QuickActions({ lockedTypes, latest }: { lockedTypes: WorkType[]; latest: { id: string; title: string } | null }) {
  const { openUpgrade } = useUpgradePrompt();

  function start(type: WorkType) {
    if (lockedTypes.includes(type)) openUpgrade({ reason: "NEED_UPGRADE", message: workTypeUpgradeMessage(type) });
    else requestHomeWorkType(type);
  }

  return (
    <ul aria-label={C.title} className="flex flex-wrap justify-center gap-2">
      <li>
        <button type="button" onClick={() => start("it-report")} className={chipClass} title={C.itReportHint}>
          <Chip icon={<BriefcaseIcon />} label={C.itReport} locked={lockedTypes.includes("it-report")} />
        </button>
      </li>
      <li>
        <button type="button" onClick={() => start("presentation")} className={chipClass} title={C.presentationHint}>
          <Chip icon={<PresentationIcon />} label={C.presentation} locked={lockedTypes.includes("presentation")} />
        </button>
      </li>
      <li>
        {latest ? (
          <Link href={`/projects/${latest.id}`} className={chipClass} title={latest.title}>
            <Chip icon={<PlayIcon />} label={C.continue} />
          </Link>
        ) : (
          <button type="button" onClick={() => requestHomeWorkType("general")} className={chipClass} title={C.continueEmptyHint}>
            <Chip icon={<SearchIcon />} label={C.continueEmpty} />
          </button>
        )}
      </li>
    </ul>
  );
}
