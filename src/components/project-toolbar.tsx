"use client";

import Link from "next/link";
import { type ReactNode, useActionState, useRef, useState, useTransition } from "react";
import { EMPTY_FILTERS, hasFilters, type SearchFilters } from "@/lib/academic/filters";
import { deleteProjectAction, renameProjectAction } from "@/lib/actions/projects";
import { refineSearchAction } from "@/lib/actions/search";
import { initialFormState } from "@/lib/actions/state";
import { PROJECT_COPY } from "@/lib/copy";
import { MoreIcon } from "./icons";
import { SearchBusyNotice, useSearchRetry } from "./search-retry";
import { ActiveFilterChips, FiltersDropdown } from "./search-filters";
import { SubmitButton } from "./submit-button";
import { cx, FormMessage, Input, Label } from "./ui";
import { useDismiss } from "./use-dismiss";

export type HistoryEntry = { id: string; label: string; filters: string };

const iconButton =
  "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-sunken hover:text-ink aria-expanded:bg-sunken aria-expanded:text-ink";
const popover = "animate-fade-up absolute right-0 top-full z-40 mt-2 rounded-2xl border border-line bg-surface p-4 shadow-pop";

export function RunSearchButton({ projectId }: { projectId: string }) {
  const [state, action] = useActionState(refineSearchAction.bind(null, projectId), initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  const retry = useSearchRetry(state, () => formRef.current?.requestSubmit());
  return (
    <form ref={formRef} action={action} onSubmit={retry.markSubmit} className="flex flex-col items-center gap-3">
      {state.busy ? <SearchBusyNotice waiting={retry.waiting} /> : <FormMessage error={state.error} />}
      <SubmitButton pendingText={PROJECT_COPY.searching}>{PROJECT_COPY.runSearch}</SubmitButton>
    </form>
  );
}

function filtersForm(filters: SearchFilters) {
  const data = new FormData();
  if (hasFilters(filters)) data.set("filters", JSON.stringify(filters));
  return data;
}

/**
 * Sticky toolbar above the results: "Filters" and the active filter chips. Applying filters or removing a
 * chip re-runs the topic as a new search (the earlier one stays in the history).
 */
export function ResultsToolbar({ projectId, filters, children }: { projectId: string; filters: SearchFilters; children?: ReactNode }) {
  const [state, action] = useActionState(refineSearchAction.bind(null, projectId), initialFormState);
  const [pending, startTransition] = useTransition();
  const lastForm = useRef<FormData | null>(null);
  const retry = useSearchRetry(state, () => {
    const form = lastForm.current;
    if (form) startTransition(() => action(form));
  });
  const submit = (form: FormData) => {
    retry.markSubmit();
    lastForm.current = form;
    action(form);
  };
  const run = (next: SearchFilters) => startTransition(() => submit(filtersForm(next)));
  const error = state.busy ? undefined : state.error;

  return (
    <div className="sticky top-16 z-10 -mx-2 mb-3 space-y-2 bg-canvas/90 px-2 py-2 backdrop-blur">
      <div className="flex flex-wrap items-center gap-2">
        <FiltersDropdown value={filters} action={submit} error={error} align="left" />
        {children}
        {hasFilters(filters) && (
          <div className="basis-full">
            <ActiveFilterChips filters={filters} onRemove={run} onClear={() => run(EMPTY_FILTERS)} pending={pending} />
          </div>
        )}
      </div>
      {state.busy ? (
        <SearchBusyNotice waiting={retry.waiting} className="flex items-center gap-2 text-sm text-muted" />
      ) : pending || !error ? null : (
        <FormMessage error={error} />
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
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={PROJECT_COPY.options} className={iconButton}>
        <MoreIcon className="size-5" />
      </button>
      {open && (
        <div className={cx(popover, "w-72 p-1.5")}>
          {mode === "menu" && (
            <>
              <button type="button" className={row} onClick={() => setMode("rename")}>{PROJECT_COPY.rename}</button>
              <button type="button" className={cx(row, "text-danger hover:bg-danger-bg")} onClick={() => setMode("delete")}>
                {PROJECT_COPY.delete}
              </button>
              {history.length > 1 && (
                <div className="mt-1 border-t border-line pt-2">
                  <p className="px-2.5 pb-1 text-xs font-semibold text-faint">{PROJECT_COPY.historyTitle}</p>
                  <ul className="max-h-56 overflow-y-auto">
                    {history.map((entry, i) => (
                      <li key={entry.id}>
                        <Link
                          href={i === 0 ? `/projects/${projectId}` : `/projects/${projectId}/searches/${entry.id}`}
                          onClick={() => setOpen(false)}
                          className={cx(row, "flex-col items-start gap-0.5", entry.id === currentSearchId && "bg-sunken")}
                        >
                          <span className="text-ink">
                            {entry.label}
                            {i === 0 && <span className="text-faint"> · {PROJECT_COPY.latest}</span>}
                          </span>
                          <span className="text-xs text-faint">{entry.filters || PROJECT_COPY.noFilters}</span>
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
              <Label htmlFor="project-title">{PROJECT_COPY.renameLabel}</Label>
              <Input id="project-title" name="title" defaultValue={title} maxLength={200} required autoFocus />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMode("menu")} className="h-8 rounded-lg px-3 text-xs font-semibold text-muted hover:bg-sunken">
                  {PROJECT_COPY.cancel}
                </button>
                <SubmitButton size="sm" pendingText={PROJECT_COPY.saving}>{PROJECT_COPY.save}</SubmitButton>
              </div>
            </form>
          )}

          {mode === "delete" && (
            <form action={deleteProjectAction.bind(null, projectId)} className="space-y-3 p-2.5">
              <p className="text-sm text-ink">{PROJECT_COPY.deleteConfirm}</p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMode("menu")} className="h-8 rounded-lg px-3 text-xs font-semibold text-muted hover:bg-sunken">
                  {PROJECT_COPY.cancel}
                </button>
                <SubmitButton size="sm" variant="danger" pendingText={PROJECT_COPY.deleting} className="bg-danger-bg">
                  {PROJECT_COPY.deleteButton}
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
  children,
}: {
  projectId: string;
  title: string;
  history: HistoryEntry[];
  currentSearchId: string | null;
  /** Shown before the menu (the work type). */
  children?: React.ReactNode;
}) {
  return (
    <div className="flex max-w-full flex-wrap items-center gap-1">
      {children}
      <ProjectMenu projectId={projectId} title={title} history={history} currentSearchId={currentSearchId} />
    </div>
  );
}
