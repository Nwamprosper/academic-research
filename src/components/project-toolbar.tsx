"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { deleteProjectAction, renameProjectAction } from "@/lib/actions/projects";
import { refineSearchAction } from "@/lib/actions/search";
import { initialFormState } from "@/lib/actions/state";
import { MoreIcon, SlidersIcon } from "./icons";
import { SubmitButton } from "./submit-button";
import { cx, FormMessage, Input, Label } from "./ui";
import { useDismiss } from "./use-dismiss";

export type HistoryEntry = { id: string; label: string; filters: string };

const iconButton =
  "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-sunken hover:text-ink aria-expanded:bg-sunken aria-expanded:text-ink";
const popover = "animate-fade-up absolute right-0 top-full z-40 mt-2 rounded-2xl border border-line bg-surface p-4 shadow-pop";

export function RunSearchButton({ projectId }: { projectId: string }) {
  const [state, action] = useActionState(refineSearchAction.bind(null, projectId), initialFormState);
  return (
    <form action={action} className="flex flex-col items-center gap-3">
      <FormMessage error={state.error} />
      <SubmitButton pendingText="Finding real papers…">Search this topic</SubmitButton>
    </form>
  );
}

function FiltersPopover({ projectId, hasSearch }: { projectId: string; hasSearch: boolean }) {
  const { open, setOpen, ref } = useDismiss();
  const [state, action] = useActionState(refineSearchAction.bind(null, projectId), initialFormState);
  if (!hasSearch) return null;

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={iconButton}>
        <SlidersIcon className="size-4" />
        <span className="hidden sm:inline">Filters</span>
      </button>
      {open && (
        <form action={action} className={cx(popover, "w-72 space-y-4")}>
          <p className="text-sm font-semibold">Refine this topic</p>
          <FormMessage error={state.error} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="yearFrom">From year</Label>
              <Input id="yearFrom" name="yearFrom" type="number" inputMode="numeric" min={1800} placeholder="2015" />
            </div>
            <div>
              <Label htmlFor="yearTo">To year</Label>
              <Input id="yearTo" name="yearTo" type="number" inputMode="numeric" min={1800} placeholder="2026" />
            </div>
          </div>
          <label className="flex items-center gap-2.5 text-sm text-ink">
            <input type="checkbox" name="openAccessOnly" className="size-4 accent-[var(--accent)]" />
            Open access only
          </label>
          <SubmitButton className="w-full" pendingText="Searching…">Apply</SubmitButton>
        </form>
      )}
    </div>
  );
}

function ProjectMenu({
  projectId,
  title,
  history,
  currentSearchId,
}: {
  projectId: string;
  title: string;
  history: HistoryEntry[];
  currentSearchId: string | null;
}) {
  const { open, setOpen, ref } = useDismiss();
  const [mode, setMode] = useState<"menu" | "rename" | "delete">("menu");

  function toggle() {
    setMode("menu");
    setOpen(!open);
  }

  const row = "flex w-full items-center rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-sunken";

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={toggle} aria-expanded={open} aria-label="Project options" className={iconButton}>
        <MoreIcon className="size-5" />
      </button>
      {open && (
        <div className={cx(popover, "w-72 p-1.5")}>
          {mode === "menu" && (
            <>
              <button type="button" className={row} onClick={() => setMode("rename")}>Rename</button>
              <button type="button" className={cx(row, "text-danger hover:bg-danger-bg")} onClick={() => setMode("delete")}>
                Delete project
              </button>
              {history.length > 1 && (
                <div className="mt-1 border-t border-line pt-2">
                  <p className="px-2.5 pb-1 text-xs font-semibold text-faint">Search history</p>
                  <ul className="max-h-56 overflow-y-auto">
                    {history.map((entry, i) => (
                      <li key={entry.id}>
                        <Link
                          href={i === 0 ? `/projects/${projectId}` : `/projects/${projectId}/searches/${entry.id}`}
                          onClick={() => setOpen(false)}
                          className={cx(row, "flex-col items-start gap-0.5", entry.id === currentSearchId && "bg-sunken")}
                        >
                          <span className="text-ink">{entry.label}{i === 0 && <span className="text-faint"> · latest</span>}</span>
                          {entry.filters && <span className="text-xs text-faint">{entry.filters}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {mode === "rename" && (
            <form
              action={async (formData) => {
                await renameProjectAction(projectId, formData);
                setOpen(false);
              }}
              className="space-y-3 p-2.5"
            >
              <Label htmlFor="project-title">Project name</Label>
              <Input id="project-title" name="title" defaultValue={title} maxLength={200} required autoFocus />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMode("menu")} className="h-8 rounded-lg px-3 text-xs font-semibold text-muted hover:bg-sunken">
                  Cancel
                </button>
                <SubmitButton size="sm" pendingText="Saving…">Save</SubmitButton>
              </div>
            </form>
          )}

          {mode === "delete" && (
            <form action={deleteProjectAction.bind(null, projectId)} className="space-y-3 p-2.5">
              <p className="text-sm text-ink">Delete this project, its searches and picks? This can&apos;t be undone.</p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMode("menu")} className="h-8 rounded-lg px-3 text-xs font-semibold text-muted hover:bg-sunken">
                  Cancel
                </button>
                <SubmitButton size="sm" variant="danger" pendingText="Deleting…" className="bg-danger-bg">
                  Delete
                </SubmitButton>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

export function ProjectToolbar({
  projectId,
  title,
  history,
  currentSearchId,
  hasSearch,
}: {
  projectId: string;
  title: string;
  history: HistoryEntry[];
  currentSearchId: string | null;
  hasSearch: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <FiltersPopover projectId={projectId} hasSearch={hasSearch} />
      <ProjectMenu projectId={projectId} title={title} history={history} currentSearchId={currentSearchId} />
    </div>
  );
}
