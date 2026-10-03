"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { setPaperPickedAction } from "@/lib/actions/papers";
import { OUTPUT_COPY, PICKS_COPY, PROJECT_COPY } from "@/lib/copy";
import { LOADING_COPY } from "@/lib/copy/loading";
import { BookmarkIcon, ChevronDownIcon, XIcon } from "./icons";
import { Loader } from "./loader";
import { NextStepBar } from "./next-step-bar";
import { PaperCard } from "./paper-card";
import { OutputList, type OutputItem } from "./project-outputs";
import { RunSearchButton } from "./project-toolbar";

export type PaperItem = {
  id: string;
  title: string;
  authors: string;
  year: number | null;
  venue: string | null;
  abstract: string | null;
  isOpenAccess: boolean;
  oaPdfUrl: string | null;
};

export type PickItem = { id: string; title: string; authors: string; year: number | null };

function toPick(paper: PaperItem): PickItem {
  const names = paper.authors.split(", ");
  const authors = names.length > 2 ? `${names.slice(0, 2).join(", ")} et al.` : paper.authors;
  return { id: paper.id, title: paper.title, authors, year: paper.year };
}

export function ProjectWorkspace({
  projectId,
  papers,
  initialPicks,
  outputs,
  state,
  filtered,
}: {
  projectId: string;
  papers: PaperItem[];
  initialPicks: PickItem[];
  outputs: OutputItem[];
  state: "results" | "no-results" | "no-search";
  filtered: boolean;
}) {
  const [picks, setPicks] = useState(initialPicks);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());
  const pickedIds = useMemo(() => new Set(picks.map((p) => p.id)), [picks]);

  async function setPicked(item: PickItem, picked: boolean) {
    if (savingIds.has(item.id)) return;
    const apply = (on: boolean) =>
      setPicks((prev) => (on ? [item, ...prev.filter((p) => p.id !== item.id)] : prev.filter((p) => p.id !== item.id)));
    const saving = (on: boolean) =>
      setSavingIds((prev) => {
        const next = new Set(prev);
        if (on) next.add(item.id);
        else next.delete(item.id);
        return next;
      });
    apply(picked);
    saving(true);
    setError(null);
    try {
      const result = await setPaperPickedAction(projectId, item.id, picked);
      if (!result.ok) {
        apply(!picked);
        setError(PICKS_COPY.failed);
      }
    } catch {
      apply(!picked);
      setError(PICKS_COPY.failed);
    } finally {
      saving(false);
    }
  }

  const paperHref = (id: string) => `/papers/${id}?project=${projectId}`;
  const picksList = (
    <PicksList picks={picks} hrefFor={paperHref} savingIds={savingIds} onRemove={(item) => setPicked(item, false)} />
  );

  // The picks column depends on the space available at the current text size, not the viewport.
  return (
    <>
      <div className="@container mt-6">
        <div className="grid gap-10 @4xl:grid-cols-[minmax(0,1fr)_18rem]">
          <section aria-label="Search results" className="min-w-0">
            {outputs.length > 0 && (
              <details className="group mb-5 rounded-2xl bg-sunken/60 p-2 @4xl:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-sm font-semibold text-ink">
                  <span>
                    {OUTPUT_COPY.listTitle} <span className="font-normal text-faint">{outputs.length}</span>
                  </span>
                  <ChevronDownIcon className="size-4 text-faint transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-1">
                  <OutputList projectId={projectId} outputs={outputs} />
                </div>
              </details>
            )}
            {state === "no-search" && (
              <EmptyState title={PROJECT_COPY.noSearchTitle} body={PROJECT_COPY.noSearchBody}>
                <RunSearchButton projectId={projectId} />
              </EmptyState>
            )}
            {state === "no-results" && (
              <EmptyState
                title={PROJECT_COPY.noResultsTitle}
                body={filtered ? PROJECT_COPY.noResultsFilteredBody : PROJECT_COPY.noResultsBody}
              />
            )}
            {state === "results" && (
              <ol className="divide-y divide-line border-t border-line">
                {papers.map((paper) => (
                  <li key={paper.id}>
                    <PaperCard
                      paper={paper}
                      href={paperHref(paper.id)}
                      picked={pickedIds.has(paper.id)}
                      saving={savingIds.has(paper.id)}
                      onTogglePick={() => setPicked(toPick(paper), !pickedIds.has(paper.id))}
                    />
                  </li>
                ))}
              </ol>
            )}

            {error && (
              <p role="alert" className="sticky bottom-4 mt-4 rounded-xl bg-danger-bg px-4 py-3 text-sm text-danger">
                {error}
              </p>
            )}

            {picks.length > 0 && (
              <NextStepBar projectId={projectId} count={picks.length} onOpenPicks={() => setSheetOpen(true)} />
            )}
          </section>

          <aside className="hidden @4xl:block" aria-label={PICKS_COPY.title}>
            <div className="sticky top-20">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-semibold text-ink">{PICKS_COPY.title}</h2>
                <span className="text-xs tabular-nums text-faint">{picks.length}</span>
              </div>
              <div className="mt-3 max-h-[calc(55dvh-4rem)] overflow-y-auto rounded-2xl bg-sunken/60 p-2">
                {picksList}
              </div>

              <div className="mt-6 flex items-baseline justify-between">
                <h2 className="text-sm font-semibold text-ink">{OUTPUT_COPY.listTitle}</h2>
                <span className="text-xs tabular-nums text-faint">{outputs.length}</span>
              </div>
              <div className="mt-3 max-h-[calc(45dvh-5rem)] overflow-y-auto rounded-2xl bg-sunken/60 p-2">
                <OutputList projectId={projectId} outputs={outputs} />
              </div>
            </div>
          </aside>
        </div>
      </div>

      {sheetOpen && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-overlay" onClick={() => setSheetOpen(false)} aria-hidden="true" />
          <div
            role="dialog"
            aria-label={PICKS_COPY.title}
            className="animate-fade-up absolute inset-x-0 bottom-0 max-h-[75dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface p-4 pb-8 shadow-pop"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold">
                {PICKS_COPY.title} <span className="font-normal text-faint">{picks.length}</span>
              </h2>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-sunken"
                aria-label={PICKS_COPY.close}
              >
                <XIcon className="size-4" />
              </button>
            </div>
            {picksList}
          </div>
        </div>
      )}
    </>
  );
}

function PicksList({
  picks,
  hrefFor,
  savingIds,
  onRemove,
}: {
  picks: PickItem[];
  hrefFor: (id: string) => string;
  savingIds: ReadonlySet<string>;
  onRemove: (item: PickItem) => void;
}) {
  if (picks.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
        <BookmarkIcon className="size-5 text-faint" />
        <p className="text-xs leading-relaxed text-muted">{PICKS_COPY.empty}</p>
      </div>
    );
  }
  return (
    <ul className="space-y-1">
      {picks.map((pick) => (
        <li
          key={pick.id}
          className="animate-fade-up group flex items-start gap-2 rounded-xl bg-surface px-3 py-2.5 shadow-sm ring-1 ring-line"
        >
          <Link href={hrefFor(pick.id)} className="min-w-0 flex-1">
            <span className="line-clamp-2 text-[0.8125rem] font-semibold leading-snug text-ink hover:text-accent">
              {pick.title}
            </span>
            <span className="mt-0.5 block truncate text-[0.6875rem] text-faint">
              {[pick.authors, pick.year].filter(Boolean).join(" · ")}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => onRemove(pick)}
            disabled={savingIds.has(pick.id)}
            aria-busy={savingIds.has(pick.id)}
            className="grid size-6 shrink-0 place-items-center rounded-md text-faint transition-colors hover:bg-sunken hover:text-ink disabled:cursor-wait"
            aria-label={`${PICKS_COPY.remove}: ${pick.title}`}
          >
            {savingIds.has(pick.id) ? (
              <Loader label={LOADING_COPY.addingPaper} className="text-xs text-accent" />
            ) : (
              <XIcon className="size-3.5" />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function EmptyState({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong px-6 py-16 text-center">
      <p className="text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}
