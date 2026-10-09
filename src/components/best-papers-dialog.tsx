"use client";

import { useRef, useState } from "react";
import { approveShortlistAction, cancelShortlistAction, proposeShortlistAction } from "@/lib/actions/best-papers";
import { BEST_PAPERS_COPY as C } from "@/lib/copy/best-papers";
import { MAX_PAPERS } from "@/lib/generation/types";
import { SHORTLIST_FOCUSES, type PaperTier, type ShortlistFocus } from "@/lib/papers/best";
import type { ShortlistProposal, ShortlistRow } from "@/lib/papers/shortlist";
import { XIcon } from "./icons";
import { Loader } from "./loader";
import { Badge, Button, cx } from "./ui";

export type ApprovedPaper = { id: string; title: string; authors: string; year: number | null; tier: PaperTier };

/**
 * "Choose best papers": a side sheet with a ranked, free recommendation. The student removes papers they
 * do not want, then approves (saved as Core and Reserve) or cancels (nothing changes).
 */
export function BestPapersButton({ projectId, onApproved }: { projectId: string; onApproved: (papers: ApprovedPaper[], message: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [focus, setFocus] = useState<ShortlistFocus>("balanced");
  const [proposal, setProposal] = useState<ShortlistProposal | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(next: ShortlistFocus) {
    if (proposal) void cancelShortlistAction(proposal.shortlistId);
    setFocus(next);
    setLoading(true);
    setError(null);
    setProposal(null);
    setRemoved(new Set());
    try {
      const result = await proposeShortlistAction(projectId, next);
      if (result.ok) setProposal(result);
      else setError(result.message);
    } catch {
      setError(C.failed);
    } finally {
      setLoading(false);
    }
  }

  function open() {
    dialog.current?.showModal();
    void load(focus);
  }

  function close() {
    if (proposal && !saving) void cancelShortlistAction(proposal.shortlistId);
    setProposal(null);
    dialog.current?.close();
  }

  const kept = proposal?.items.filter((i) => !removed.has(i.paperId)) ?? [];
  const core = kept.filter((i) => i.tier === "core");
  const reserve = kept.filter((i) => i.tier === "reserve");
  const keptIds = new Set(kept.map((i) => i.paperId));
  const otherCore = proposal?.existingCore.filter((id) => !keptIds.has(id)).length ?? 0;
  const overLimit = otherCore + core.length > MAX_PAPERS;

  async function approve() {
    if (!proposal) return;
    setSaving(true);
    setError(null);
    try {
      const result = await approveShortlistAction(
        proposal.shortlistId,
        core.map((i) => i.paperId),
        reserve.map((i) => i.paperId),
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onApproved(
        kept.map((i) => ({ id: i.paperId, title: i.title, authors: i.authors, year: i.year, tier: i.tier })),
        result.message,
      );
      setProposal(null);
      dialog.current?.close();
    } catch {
      setError(C.approveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={open}>
        {C.button}
        <Badge tone="oa">{C.free}</Badge>
      </Button>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => e.target === dialog.current && close()}
        aria-labelledby="best-papers-title"
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-xl bg-surface p-0 text-ink shadow-xl backdrop:bg-overlay sm:rounded-l-2xl"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 id="best-papers-title" className="text-sm font-semibold text-ink">
              {C.title}
            </h2>
            <button type="button" onClick={close} aria-label={C.cancel} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-sunken">
              <XIcon className="size-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <p className="text-xs leading-relaxed text-muted">{C.intro}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface pl-3.5 pr-2 text-sm text-muted shadow-sm focus-within:border-accent">
                <span>{C.focusLabel}:</span>
                <select
                  value={focus}
                  onChange={(e) => void load(e.target.value as ShortlistFocus)}
                  disabled={loading || saving}
                  className="cursor-pointer bg-transparent pr-1 font-semibold text-ink outline-none"
                >
                  {SHORTLIST_FOCUSES.map((f) => (
                    <option key={f} value={f}>
                      {C.focus[f]}
                    </option>
                  ))}
                </select>
              </label>
              <Button variant="ghost" size="sm" onClick={() => void load(focus)} disabled={loading || saving}>
                {C.rerun}
              </Button>
            </div>

            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-danger-bg px-4 py-3 text-sm text-danger">
                {error}
              </p>
            )}
            {loading && (
              <div className="mt-8 flex justify-center">
                <Loader label={C.choosing} className="text-sm text-accent" />
              </div>
            )}

            {proposal && proposal.items.length === 0 && <p className="mt-6 text-sm text-muted">{C.empty}</p>}
            {proposal && proposal.items.length > 0 && (
              <>
                {proposal.items.length < proposal.size.core + proposal.size.reserve && (
                  <p className="mt-4 text-xs text-muted">{C.tooFew(proposal.items.length)}</p>
                )}
                {proposal.keptOutside > 0 && <p className="mt-2 text-xs text-muted">{C.keptOutside(proposal.keptOutside)}</p>}
                <Group title={C.coreTitle} hint={C.coreHint} rows={core} onRemove={(id) => setRemoved((s) => new Set(s).add(id))} disabled={saving} />
                <Group title={C.reserveTitle} hint={C.reserveHint} rows={reserve} onRemove={(id) => setRemoved((s) => new Set(s).add(id))} disabled={saving} />
                {kept.length === 0 && <p className="mt-4 text-sm text-muted">{C.noneLeft}</p>}
              </>
            )}
          </div>

          <div className="border-t border-line px-5 py-3">
            {overLimit && (
              <p role="alert" className="mb-2 text-xs text-danger">
                {C.tooManyCore(MAX_PAPERS)}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={close} disabled={saving}>
                {C.cancel}
              </Button>
              <Button size="sm" onClick={approve} disabled={!proposal || kept.length === 0 || overLimit || saving || loading} aria-busy={saving}>
                {saving ? <Loader silent className="text-xs" /> : null}
                {saving ? C.approving : C.approve(core.length, reserve.length)}
              </Button>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}

function Group({ title, hint, rows, onRemove, disabled }: { title: string; hint: string; rows: ShortlistRow[]; onRemove: (id: string) => void; disabled: boolean }) {
  if (rows.length === 0) return null;
  return (
    <section className="mt-5">
      <h3 className="flex items-baseline justify-between text-sm font-semibold text-ink">
        {title}
        <span className="text-xs font-normal tabular-nums text-faint">{rows.length}</span>
      </h3>
      <p className="text-xs text-muted">{hint}</p>
      <ol className="mt-2 space-y-2">
        {rows.map((row) => (
          <li key={row.paperId} className="rounded-xl bg-surface px-3 py-2.5 shadow-sm ring-1 ring-line">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[0.8125rem] font-semibold leading-snug text-ink">{row.title}</p>
                <p className="mt-0.5 truncate text-[0.6875rem] text-faint">{[row.authors, row.year, row.venue].filter(Boolean).join(" · ")}</p>
                <p className="mt-1 text-xs text-muted">{row.reason}</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {row.criteria.map((c) => (
                    <Badge key={c} tone={c === "abstract-only" ? "paywall" : c === "full-text" ? "oa" : "neutral"}>
                      {C.criteria[c]}
                    </Badge>
                  ))}
                  {row.inList && <Badge tone="accent">{C.inList}</Badge>}
                </div>
                {row.criteria.includes("abstract-only") && <p className="mt-1 text-[0.6875rem] text-paywall">{C.abstractOnlyNote}</p>}
              </div>
              <button
                type="button"
                onClick={() => onRemove(row.paperId)}
                disabled={disabled}
                aria-label={C.removeLabel(row.title)}
                className={cx("grid size-6 shrink-0 place-items-center rounded-md text-faint transition-colors hover:bg-sunken hover:text-ink")}
              >
                <XIcon className="size-3.5" />
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
