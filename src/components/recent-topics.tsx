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
export function RecentTopics({ projects, limit, empty }: { projects: RecentTopic[]; limit: number; empty: string }) {
  const patches = useProjectPatches();
  const { visible } = arrangeProjects(projects, patches);
  const shown = visible.slice(0, limit);

  if (shown.length === 0) return <p className="mt-3 px-1 text-sm text-muted">{empty}</p>;
  return (
    <ul className="mt-2 divide-y divide-line">
      {shown.map((project) => (
        <RecentRow key={project.id} project={project} />
      ))}
    </ul>
  );
}
