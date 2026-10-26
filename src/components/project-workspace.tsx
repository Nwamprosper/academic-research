"use client";

import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { hasFilters as filtersActive, type SearchFilters } from "@/lib/academic/filters";
import { setPaperTierAction } from "@/lib/actions/best-papers";
import { setPaperPickedAction } from "@/lib/actions/papers";
import { deleteFileAction } from "@/lib/actions/uploads";
import type { NextStepPricing } from "@/lib/billing/types";
import { OUTPUT_COPY, PICKS_COPY, PROJECT_COPY } from "@/lib/copy";
import { ERROR_COPY, LOADING_COPY } from "@/lib/copy/loading";
import { BEST_PAPERS_COPY } from "@/lib/copy/best-papers";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { MAX_PAPERS } from "@/lib/generation/types";
import type { PaperTier } from "@/lib/papers/best";
import type { FileItem } from "@/lib/uploads/kinds";
import { BestPapersButton, type ApprovedPaper } from "./best-papers-dialog";
import { BookmarkIcon, ChevronDownIcon, FileTextIcon, XIcon } from "./icons";
import { Loader } from "./loader";
import { NextStepBar, type PanelState, type ProjectPanelData } from "./next-step-bar";
import { PaperCard } from "./paper-card";
import { useProjectUploads, type ProjectUploads } from "./project-files";
import { OutputList, type OutputItem } from "./project-outputs";
import { ResultsToolbar, RunSearchButton } from "./project-toolbar";
import { StepIndicator } from "./step-indicator";
import { Button, cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

export type PaperItem = {
  id: string;
  title: string;
  authors: string;
  year: number | null;
  venue: string | null;
  abstract: string | null;
  isOpenAccess: boolean;
  oaPdfUrl: string | null;
  /** Reference details the source record still lacks (empty or absent = complete). */
  missingFields?: string[];
};

export type PickItem = { id: string; title: string; authors: string; year: number | null; tier: PaperTier };

type SortKey = keyof typeof PICKS_COPY.sorts;

const PAGE_SIZE = 10;
const TOP_PICK = 10;
const IDEAL_MIN = 8;
const IDEAL_MAX = 15;

function toPick(paper: PaperItem): PickItem {
  const names = paper.authors.split(", ");
  const authors = names.length > 2 ? `${names.slice(0, 2).join(", ")} et al.` : paper.authors;
  return { id: paper.id, title: paper.title, authors, year: paper.year, tier: "core" };
}

function sortPapers(papers: PaperItem[], sort: SortKey): PaperItem[] {
  if (sort === "newest") return [...papers].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  if (sort === "open") return [...papers].sort((a, b) => Number(b.isOpenAccess) - Number(a.isOpenAccess));
  return papers;
}

export function ProjectWorkspace({
  projectId,
  papers,
  initialPicks,
  outputs,
  pricing,
  state,
  filters,
  panelData,
}: {
  projectId: string;
  papers: PaperItem[];
  initialPicks: PickItem[];
  outputs: OutputItem[];
  pricing: NextStepPricing;
  state: "results" | "no-results" | "no-search";
  /** Filters of the search on screen (null without a search); shown in the toolbar above the results. */
  filters: SearchFilters | null;
  /** Project details and uploads for the Step 2 panel's optional area. */
  panelData: ProjectPanelData;
}) {
  const uploads = useProjectUploads(projectId, pricing.plan, panelData.uploads.config);
  const filtered = Boolean(filters && filtersActive(filters));
  const [picks, setPicks] = useState(initialPicks);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [panel, setPanel] = useState<PanelState>({ open: false, focus: null });
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = useState<SortKey>("relevant");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selectingTop, setSelectingTop] = useState(false);
  const pickedIds = useMemo(() => new Set(picks.map((p) => p.id)), [picks]);
  const sorted = useMemo(() => sortPapers(papers, sort), [papers, sort]);
  const shown = sorted.slice(0, visible);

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

  async function moveTier(item: PickItem, tier: PaperTier) {
    if (savingIds.has(item.id)) return;
    const apply = (t: PaperTier) => setPicks((prev) => prev.map((p) => (p.id === item.id ? { ...p, tier: t } : p)));
    apply(tier);
    setError(null);
    setNotice(null);
    try {
      const result = await setPaperTierAction(projectId, item.id, tier);
      if (!result.ok) {
        apply(item.tier);
        setError(result.message);
      }
    } catch {
      apply(item.tier);
      setError(PICKS_COPY.failed);
    }
  }

  function approved(list: ApprovedPaper[], message: string) {
    const ids = new Set(list.map((p) => p.id));
    setPicks((prev) => [...list, ...prev.filter((p) => !ids.has(p.id))]);
    setError(null);
    setNotice(message);
  }

  const corePicks = picks.filter((p) => p.tier === "core");
  const reservePicks = picks.filter((p) => p.tier === "reserve");
  const room = Math.max(0, MAX_PAPERS - corePicks.length);
  const topCandidates = sorted.filter((p) => !pickedIds.has(p.id)).slice(0, Math.min(TOP_PICK, room));

  async function selectTop() {
    setSelectingTop(true);
    try {
      for (const paper of topCandidates) await setPicked(toPick(paper), true);
    } finally {
      setSelectingTop(false);
    }
  }

  const paperHref = (id: string) => `/papers/${id}?project=${projectId}`;
  const readyFiles = uploads.files.filter((f) => f.status === "ready");

  // The side column depends on the space available at the current text size, not the viewport.
  return (
    <div className="@container mt-6">
      <StepIndicator current={picks.length > 0 ? 2 : 1} className="mb-6" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="Search results" className="min-w-0">
          {filters && state !== "no-search" && (
            <ResultsToolbar projectId={projectId} filters={filters}>
              {state === "results" && (
                <>
                  <label className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface pl-3.5 pr-2 text-sm text-muted shadow-sm focus-within:border-accent">
                    <span>{PICKS_COPY.sortLabel}:</span>
                    <select
                      value={sort}
                      onChange={(e) => setSort(e.target.value as SortKey)}
                      className="cursor-pointer bg-transparent pr-1 font-semibold text-ink outline-none"
                    >
                      {(Object.keys(PICKS_COPY.sorts) as SortKey[]).map((key) => (
                        <option key={key} value={key}>
                          {PICKS_COPY.sorts[key]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="ml-auto" />
                  <BestPapersButton projectId={projectId} onApproved={approved} />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={selectTop}
                    disabled={selectingTop || topCandidates.length === 0}
                    aria-busy={selectingTop}
                  >
                    {selectingTop ? <Loader silent className="text-xs" /> : null}
                    {selectingTop ? PICKS_COPY.selectingTop : PICKS_COPY.selectTop(TOP_PICK)}
                  </Button>
                </>
              )}
            </ResultsToolbar>
          )}

          {error && (
            <p role="alert" className="mb-4 rounded-xl bg-danger-bg px-4 py-3 text-sm text-danger">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="mb-4 rounded-xl bg-oa-bg px-4 py-3 text-sm text-oa">
              {notice}
            </p>
          )}

          {state === "no-search" && (
            <EmptyState title={PROJECT_COPY.noSearchTitle} body={PROJECT_COPY.noSearchBody}>
              <RunSearchButton projectId={projectId} />
            </EmptyState>
          )}
          {state === "no-results" && (
            <EmptyState title={PROJECT_COPY.noResultsTitle} body={filtered ? PROJECT_COPY.noResultsFilteredBody : PROJECT_COPY.noResultsBody} />
          )}
          {state === "results" && (
            <>
              <ol className="space-y-3">
                {shown.map((paper) => (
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
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-sm text-muted">
                <span aria-live="polite">{PICKS_COPY.showing(shown.length, sorted.length)}</span>
                {shown.length < sorted.length && (
                  <Button variant="secondary" size="sm" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                    {PICKS_COPY.loadMore}
                  </Button>
                )}
              </div>
            </>
          )}
        </section>

        <aside className="space-y-5 @4xl:sticky @4xl:top-20 @4xl:self-start" aria-label={PICKS_COPY.title}>
          <SideCard title={PICKS_COPY.cardTitle} count={PICKS_COPY.papersCount(corePicks.length)} defaultOpen>
            <SelectionMeter count={corePicks.length} />
            <div className="mt-3 max-h-[calc(50dvh-6rem)] overflow-y-auto">
              {reservePicks.length > 0 && <p className="mb-1 px-1 text-xs font-semibold text-ink">{BEST_PAPERS_COPY.picksCore}</p>}
              <PicksList
                picks={corePicks}
                hrefFor={paperHref}
                savingIds={savingIds}
                onRemove={(item) => setPicked(item, false)}
                onMove={reservePicks.length > 0 ? (item) => moveTier(item, "reserve") : undefined}
              />
              {reservePicks.length > 0 && (
                <div className="mt-3 border-t border-line pt-3">
                  <p className="flex items-baseline justify-between px-1 text-xs font-semibold text-ink">
                    {BEST_PAPERS_COPY.picksReserve}
                    <span className="font-normal tabular-nums text-faint">{reservePicks.length}</span>
                  </p>
                  <p className="mb-2 px-1 text-[0.6875rem] text-muted">{BEST_PAPERS_COPY.reserveHint}</p>
                  <PicksList
                    picks={reservePicks}
                    hrefFor={paperHref}
                    savingIds={savingIds}
                    onRemove={(item) => setPicked(item, false)}
                    onMove={(item) => moveTier(item, "core")}
                  />
                </div>
              )}
              {readyFiles.length > 0 && <MaterialsList files={readyFiles} uploads={uploads} />}
            </div>
          </SideCard>
          <SideCard title={OUTPUT_COPY.listTitle} count={String(outputs.length)} defaultOpen={outputs.length > 0}>
            <div className="max-h-[calc(40dvh-4rem)] overflow-y-auto">
              <OutputList projectId={projectId} outputs={outputs} />
            </div>
          </SideCard>
        </aside>
      </div>

      <NextStepBar
        projectId={projectId}
        count={corePicks.length}
        pricing={pricing}
        data={panelData}
        uploads={uploads}
        panel={panel}
        onPanelChange={setPanel}
      />
    </div>
  );
}

/** A side-column card; on narrow screens its body folds away behind the header. */
function SideCard({ title, count, defaultOpen = false, children }: { title: string; count: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
      <h2>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex w-full items-baseline justify-between gap-2 text-left @4xl:pointer-events-none"
        >
          <span className="text-sm font-semibold text-ink">{title}</span>
          <span className="flex items-center gap-1.5 text-xs tabular-nums text-faint">
            {count}
            <ChevronDownIcon className={cx("size-4 transition-transform @4xl:hidden", open && "rotate-180")} aria-hidden />
          </span>
        </button>
      </h2>
      <div className={cx("mt-3", !open && "hidden @4xl:block")}>{children}</div>
    </section>
  );
}

/** Progress towards the range that suits a literature review. */
function SelectionMeter({ count }: { count: number }) {
  const value = Math.min(1, count / IDEAL_MAX);
  const inRange = count >= IDEAL_MIN && count <= IDEAL_MAX;
  return (
    <div>
      <div
        className="h-2 overflow-hidden rounded-full bg-sunken"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={IDEAL_MAX}
        aria-valuenow={Math.min(count, IDEAL_MAX)}
        aria-label={PICKS_COPY.papersCount(count)}
      >
        <div className={cx("meter-fill h-full rounded-full", inRange ? "bg-oa" : "bg-accent")} style={{ width: `${value * 100}%` }} />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted">{PICKS_COPY.hint}</p>
    </div>
  );
}

function PicksList({
  picks,
  hrefFor,
  savingIds,
  onRemove,
  onMove,
}: {
  picks: PickItem[];
  hrefFor: (id: string) => string;
  savingIds: ReadonlySet<string>;
  onRemove: (item: PickItem) => void;
  /** Moves a paper to the other tier (Core to Reserve, or Reserve to Core). */
  onMove?: (item: PickItem) => void;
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
          {onMove && (
            <button
              type="button"
              onClick={() => onMove(pick)}
              disabled={savingIds.has(pick.id)}
              className="shrink-0 pt-0.5 text-[0.6875rem] font-semibold text-muted hover:text-accent-ink"
              aria-label={pick.tier === "core" ? BEST_PAPERS_COPY.moveToReserveLabel(pick.title) : BEST_PAPERS_COPY.moveToCoreLabel(pick.title)}
            >
              {pick.tier === "core" ? BEST_PAPERS_COPY.moveToReserve : BEST_PAPERS_COPY.moveToCore}
            </button>
          )}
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

/** "Your materials": the project's ready uploads, used as sources together with the selected papers. */
function MaterialsList({ files, uploads }: { files: FileItem[]; uploads: ProjectUploads }) {
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="flex items-baseline justify-between px-1 text-xs font-semibold text-ink">
        {PICKS_COPY.materialsTitle}
        <span className="font-normal tabular-nums text-faint">{PICKS_COPY.materialsCount(files.length)}</span>
      </p>
      <ul className="mt-2 space-y-1">
        {files.map((file) => (
          <MaterialRow key={file.id} file={file} uploads={uploads} />
        ))}
      </ul>
    </div>
  );
}

function MaterialRow({ file, uploads }: { file: FileItem; uploads: ProjectUploads }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteFileAction(file.id);
      if (result.ok) {
        uploads.setFiles((list) => list.filter((f) => f.id !== file.id));
        void uploads.refresh();
        return;
      }
      setConfirming(false);
      setError(result.message);
    }, () => {
      setConfirming(false);
      setError(ERROR_COPY.action);
    });
  }

  return (
    <li className="animate-fade-up rounded-xl bg-surface px-3 py-2.5 shadow-sm ring-1 ring-line">
      <div className="flex items-start gap-2">
        <FileTextIcon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.8125rem] font-semibold leading-snug text-ink">{file.name}</p>
          <p className="text-[0.6875rem] text-faint">{UPLOADS_COPY.kindShort[file.kind]}</p>
        </div>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="shrink-0 text-[0.6875rem] font-semibold text-muted hover:text-danger"
            aria-label={PICKS_COPY.removeMaterialLabel(file.name)}
          >
            {PICKS_COPY.removeMaterial}
          </button>
        )}
      </div>
      {confirming && (
        <div role="alertdialog" aria-label={PICKS_COPY.removeMaterialLabel(file.name)} className="mt-2 rounded-lg bg-danger-bg px-2.5 py-2">
          <p className="text-xs text-ink">{UPLOADS_COPY.removeConfirm(file.name)}</p>
          <div className="mt-1.5 flex gap-1.5">
            <Button variant="danger" size="sm" onClick={remove} disabled={pending}>
              {pending ? <Loader silent className="text-xs" /> : null}
              {UPLOADS_COPY.removeYes}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={pending}>
              {UPLOADS_COPY.cancel}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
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
