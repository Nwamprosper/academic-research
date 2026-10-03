"use client";

import Link from "next/link";
import { useState } from "react";
import { PROJECT_MENU_COPY } from "@/lib/copy/project-menu";
import { arrangeProjects } from "@/lib/projects/order";
import { ChevronDownIcon } from "./icons";
import { PinIcon, ProjectMoreButton, useProjectMenuTrigger, useProjectPatches } from "./project-menu";
import { cx } from "./ui";

export type SidebarProject = { id: string; title: string; pinnedAt: Date | null; hiddenAt: Date | null; updatedAt: Date };

const DOT_COLORS = ["bg-indigo-400", "bg-emerald-400", "bg-amber-400", "bg-rose-400", "bg-sky-400", "bg-violet-400"];

function dotColor(id: string) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return DOT_COLORS[hash % DOT_COLORS.length];
}

function ProjectRow({ project, active, muted }: { project: SidebarProject; active: boolean; muted?: boolean }) {
  const rowProps = useProjectMenuTrigger(project);
  return (
    <li className="group relative">
      <Link
        href={`/projects/${project.id}`}
        title={project.title}
        {...rowProps}
        className={cx(
          "flex select-none items-center gap-2.5 rounded-lg py-2 pl-2.5 pr-8 text-sm transition-colors [-webkit-touch-callout:none]",
          active ? "bg-accent-soft font-semibold text-accent-ink" : "text-muted hover:bg-sunken hover:text-ink",
          muted && !active && "text-faint",
        )}
      >
        <span className={cx("size-2 shrink-0 rounded-full", dotColor(project.id), muted && "opacity-50")} />
        <span className="min-w-0 flex-1 truncate">{project.title}</span>
        {project.pinnedAt && !project.hiddenAt && (
          <PinIcon className="size-3.5 shrink-0 text-faint" aria-label={PROJECT_MENU_COPY.pinned} role="img" aria-hidden={false} />
        )}
      </Link>
      <ProjectMoreButton target={project} className="absolute right-1 top-1/2 -translate-y-1/2" />
    </li>
  );
}

/** Sidebar project list: pinned first, then by activity; hidden projects in a collapsed section at the end. */
export function SidebarProjects({ projects, pathname }: { projects: SidebarProject[]; pathname: string }) {
  const patches = useProjectPatches();
  const { visible, hidden } = arrangeProjects(projects, patches);
  const [showHidden, setShowHidden] = useState(false);
  const isActive = (id: string) => pathname.startsWith(`/projects/${id}`);

  return (
    <>
      {visible.length === 0 ? (
        <p className="px-2.5 py-1.5 text-xs leading-relaxed text-faint">Topics you search are saved here.</p>
      ) : (
        <ul className="space-y-0.5">
          {visible.map((project) => (
            <ProjectRow key={project.id} project={project} active={isActive(project.id)} />
          ))}
        </ul>
      )}

      {hidden.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowHidden((v) => !v)}
            aria-expanded={showHidden}
            aria-controls="sidebar-hidden-projects"
            className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-faint transition-colors hover:bg-sunken hover:text-ink"
          >
            <ChevronDownIcon className={cx("size-3.5 transition-transform", !showHidden && "-rotate-90")} />
            {PROJECT_MENU_COPY.hiddenToggle(hidden.length)}
          </button>
          {showHidden && (
            <ul id="sidebar-hidden-projects" className="mt-0.5 space-y-0.5">
              {hidden.map((project) => (
                <ProjectRow key={project.id} project={project} active={isActive(project.id)} muted />
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
