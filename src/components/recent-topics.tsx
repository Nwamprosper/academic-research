"use client";

import Link from "next/link";
import { PROJECT_MENU_COPY } from "@/lib/copy/project-menu";
import { arrangeProjects } from "@/lib/projects/order";
import { ClockIcon } from "./icons";
import { PinIcon, ProjectMoreButton, useProjectMenuTrigger, useProjectPatches } from "./project-menu";

export type RecentTopic = {
  id: string;
  title: string;
  pinnedAt: Date | null;
  hiddenAt: Date | null;
  updatedAt: Date;
  /** Preformatted on the server ("3 sources", "Yesterday") so the client renders the same text. */
  sources: string;
  when: string;
};

function CompactRow({ project }: { project: RecentTopic }) {
  const rowProps = useProjectMenuTrigger(project);
  return (
    <li className="group relative">
      <Link
        href={`/projects/${project.id}`}
        {...rowProps}
        className="-mx-2 flex select-none items-center gap-3 rounded-xl py-2.5 pl-2 pr-10 transition-colors hover:bg-sunken/70 [-webkit-touch-callout:none]"
      >
        <span className="dash-icon grid size-8 shrink-0 place-items-center rounded-lg">
          {project.pinnedAt ? (
            <PinIcon className="size-3.5" role="img" aria-hidden={false} aria-label={PROJECT_MENU_COPY.pinned} />
          ) : (
            <ClockIcon className="size-3.5" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">{project.title}</span>
          <span className="block truncate text-xs text-muted">
            {project.when} · {project.sources}
          </span>
        </span>
      </Link>
      <ProjectMoreButton target={project} className="absolute right-0 top-1/2 -translate-y-1/2" />
    </li>
  );
}

function RecentRow({ project }: { project: RecentTopic }) {
  const rowProps = useProjectMenuTrigger(project);
  return (
    <li className="group relative">
      <Link
        href={`/projects/${project.id}`}
        {...rowProps}
        className="-mx-2 flex select-none items-center gap-3 rounded-lg py-3.5 pl-3 pr-10 text-sm transition-colors hover:bg-sunken [-webkit-touch-callout:none]"
      >
        {project.pinnedAt ? (
          <PinIcon className="size-4 shrink-0 text-accent" role="img" aria-hidden={false} aria-label={PROJECT_MENU_COPY.pinned} />
        ) : (
          <ClockIcon className="size-4 shrink-0 text-faint" />
        )}
        <span className="min-w-0 flex-1 truncate font-medium text-ink">{project.title}</span>
        <span className="hidden w-32 shrink-0 text-right text-xs text-muted sm:block">{project.sources}</span>
        <span className="w-20 shrink-0 text-right text-xs text-faint">{project.when}</span>
      </Link>
      <ProjectMoreButton target={project} className="absolute right-0 top-1/2 -translate-y-1/2" />
    </li>
  );
}

/** Home "Recent topics": pinned first, hidden projects left out; uses the same menu as the sidebar. */
export function RecentTopics({
  projects,
  limit,
  empty,
  compact = false,
}: {
  projects: RecentTopic[];
  limit: number;
  empty: string;
  /** Dashboard card: two-line rows with a tinted icon and the last activity under the title. */
  compact?: boolean;
}) {
  const patches = useProjectPatches();
  const { visible } = arrangeProjects(projects, patches);
  const shown = visible.slice(0, limit);

  if (shown.length === 0) {
    return <p className={compact ? "my-auto py-4 text-sm leading-relaxed text-muted" : "mt-3 px-1 text-sm text-muted"}>{empty}</p>;
  }
  if (compact) {
    return (
      <ul className="-my-1 space-y-0.5">
        {shown.map((project) => (
          <CompactRow key={project.id} project={project} />
        ))}
      </ul>
    );
  }
  return (
    <ul className="mt-2 divide-y divide-line">
      {shown.map((project) => (
        <RecentRow key={project.id} project={project} />
      ))}
    </ul>
  );
}
