"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  approveSegmentAction,
  attachChapterUploadAction,
  cancelDocumentAction,
  continueWithPlaceholderAction,
  nudgeDocumentAction,
  removeChapterUploadAction,
  retryDocumentAction,
  rewriteSegmentAction,
  unlockPreviewAction,
} from "@/lib/actions/full-document";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import type { StoredReference } from "@/lib/generation/types";
import type { ConsistencyChecks, DocumentStatus, FitChecks, SegmentStatus } from "@/lib/full-document/types";
import { DOCUMENT_STATUSES, isSettled, MAX_SEGMENT_REWRITES } from "@/lib/full-document/types";
import { acceptAttribute, isLegacyWord, kindFromName, type UploadKind } from "@/lib/uploads/kinds";
import { AlertIcon, CheckIcon, LockIcon, UploadIcon } from "./icons";
import { Loader } from "./loader";
import { OutputDocument } from "./output-document";
import { sendProjectFile } from "./project-files";
import { Badge, Button, FormMessage, Textarea, cx } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

const P = FULL_DOCUMENT_COPY.progress;
const POLL_MS = 4_000;
/** Failed checks in a row before the page says it cannot reach the server. */
const POLL_FAILURES_SHOWN = 3;
/** A running document whose steps have not changed for this long is shown as stalled, with a way to retry. */
const STALL_MS = 3 * 60 * 1000;

const isKnownStatus = (status: string) => (DOCUMENT_STATUSES as readonly string[]).includes(status);

/** What changes when a document makes progress (a step starts, ends or waits). */
const progressSignature = (view: { status: string; segments: { key: string; status: string }[] }) => `${view.status}|${view.segments.map((s) => `${s.key}:${s.status}`).join(",")}`;

export type ProgressSegment = {
  id: string;
  key: string;
  kind: string;
  role: string;
  title: string;
  /** "Chapter Three" or the section title. */
  label: string;
  status: string;
  error: string | null;
  content: string | null;
  references: StoredReference[];
  checks: unknown;
  rewrites: number;
  upload: { prompt: string; blocking: boolean; formats: string[] } | null;
  files: { id: string; originalName: string; status: string; error: string | null }[];
};

export type ProgressView = {
  id: string;
  projectId: string;
  status: string;
  error: string | null;
  higherDegree: boolean;
  coinsCharged: number;
  price: number;
  preview: boolean;
  remainingPrice: number;
  outputId: string | null;
  segments: ProgressSegment[];
};

/** Live progress of a full document: the step list, chapter uploads, checks, approvals and the controls. */
export function FullDocumentProgress({
  initial,
  uploadKinds,
  labels,
  canContinue,
}: {
  initial: ProgressView;
  /** Upload kinds the plan allows for chapter files. */
  uploadKinds: UploadKind[];
  /** Segment key → "Chapter Three" etc. (computed on the server). */
  labels: Record<string, string>;
  /** The plan includes full documents: a preview can be continued. */
  canContinue: boolean;
}) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const [view, setView] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const finished = isSettled(view.status);
  const lastStatus = useRef(initial.status);
  const [pollProblem, setPollProblem] = useState<"signed-out" | "unreachable" | null>(null);
  const [stalled, setStalled] = useState(false);
  const failures = useRef(0);
  // `at` is set on the first check (reading the clock while rendering is not allowed).
  const progress = useRef({ signature: progressSignature(initial), at: 0 });

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/documents/${encodeURIComponent(view.id)}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      // Never silent: after a few failed checks the page says so (and keeps trying until the document is in a final state).
      failures.current += 1;
      if (response?.status === 401) setPollProblem("signed-out");
      else if (failures.current >= POLL_FAILURES_SHOWN) setPollProblem("unreachable");
      return;
    }
    const data = (await response.json().catch(() => null)) as (Omit<ProgressView, "segments"> & { segments: Omit<ProgressSegment, "label">[] }) | null;
    if (!data) {
      failures.current += 1;
      if (failures.current >= POLL_FAILURES_SHOWN) setPollProblem("unreachable");
      return;
    }
    failures.current = 0;
    setPollProblem(null);
    const signature = progressSignature(data);
    if (progress.current.at === 0 || signature !== progress.current.signature) progress.current = { signature, at: Date.now() };
    setStalled(data.status === "running" && Date.now() - progress.current.at > STALL_MS);
    setView({ ...data, segments: data.segments.map((s) => ({ ...s, label: labels[s.key] ?? s.title })) });
    if (data.status !== lastStatus.current) {
      lastStatus.current = data.status;
      if (isSettled(data.status)) router.refresh();
    }
  }, [view.id, labels, router]);

  useEffect(() => {
    if (finished) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [finished, refresh]);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busy = pending ? busyKey : null;

  const act: Act = (key, run) => {
    if (pending) return;
    setError(null);
    setBusyKey(key);
    startTransition(async () => {
      try {
        const result = await run();
        if (!result.ok) setError(result.message ?? FULL_DOCUMENT_COPY.errors.generic);
        await refresh();
      } catch (caught) {
        console.error(caught);
        setError(FULL_DOCUMENT_COPY.errors.generic);
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-3 shadow-soft">
        <div className="flex items-center gap-2 text-sm">
          {!finished && view.status === "running" && <Loader label={P.statuses.running} />}
          <span className="font-semibold text-ink">{P.statuses[view.status as DocumentStatus] ?? view.status}</span>
          <span className="text-faint">·</span>
          <span className="text-muted">{P.coins(view.coinsCharged, view.price)}</span>
        </div>
        <div className="flex items-center gap-2">
          {view.status === "failed" && (
            <Button type="button" size="sm" onClick={() => act("retry", () => retryDocumentAction(view.id))} disabled={pending}>
              {busy === "retry" ? <Loader label={P.retrying} showLabel /> : P.tryAgain}
            </Button>
          )}
          {(!finished || view.status === "preview") && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                const preview = view.status === "preview";
                if (window.confirm(preview ? P.discardConfirm : P.cancelConfirm)) act("cancel", () => cancelDocumentAction(view.id));
              }}
            >
              {busy === "cancel" && <Loader silent />}
              {view.status === "preview" ? P.discardPreview : P.cancel}
            </Button>
          )}
        </div>
      </div>
      {view.status === "failed" && view.error && <FormMessage error={view.error} />}
      {error && <FormMessage error={error} />}
      {!finished && !isKnownStatus(view.status) && <FormMessage error={P.unknownStatus} />}
      {pollProblem && !finished && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-paywall/40 bg-paywall-bg px-5 py-3 text-sm text-paywall" role="alert">
          <span>{pollProblem === "signed-out" ? P.pollSignedOut : P.pollFailed}</span>
          {pollProblem === "unreachable" && (
            <Button type="button" size="sm" variant="secondary" onClick={() => void refresh()}>
              {P.checkAgain}
            </Button>
          )}
        </div>
      )}
      {stalled && !finished && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-paywall/40 bg-paywall-bg px-5 py-3 text-sm text-paywall" role="alert">
          <span>{P.noProgress}</span>
          <Button
            type="button"
            size="sm"
            disabled={pending}
            onClick={() =>
              act("nudge", async () => {
                const result = await nudgeDocumentAction(view.id);
                progress.current = { ...progress.current, at: Date.now() };
                setStalled(false);
                return result;
              })
            }
          >
            {busy === "nudge" ? <Loader label={P.nudging} showLabel /> : P.nudge}
          </Button>
        </div>
      )}
      {!finished && <p className="text-xs text-faint">{P.updated}</p>}
      {view.status === "preview" && (
        <div className="rounded-2xl border border-accent/40 bg-accent-soft/40 px-5 py-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <LockIcon className="size-4 text-accent" />
            {canContinue ? P.continueTitle : P.previewTitle}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">{canContinue ? P.continueBody(view.remainingPrice) : P.previewBody}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {canContinue ? (
              <Button
                type="button"
                size="sm"
                disabled={pending}
                onClick={() =>
                  act("continue", async () => {
                    const result = await unlockPreviewAction(view.id);
                    if (!result.ok && "upgrade" in result) openUpgrade({ reason: "NEED_UPGRADE", message: UPGRADE_COPY.friction.previewChapters });
                    if (result.ok) router.refresh();
                    return result;
                  })
                }
              >
                {busy === "continue" ? <Loader label={P.continuing} showLabel /> : P.continue}
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={() => openUpgrade({ reason: "NEED_UPGRADE", message: UPGRADE_COPY.friction.previewChapters })}>
                {UPGRADE_COPY.upgrade}
              </Button>
            )}
          </div>
        </div>
      )}

      <ol className="relative">
        {view.segments.map((segment, i) => (
          <SegmentRow
            key={segment.id}
            last={i === view.segments.length - 1}
            segment={segment}
            documentId={view.id}
            projectId={view.projectId}
            finished={finished}
            uploadKinds={uploadKinds}
            pending={pending}
            busy={busy}
            act={act}
            onChanged={refresh}
          />
        ))}
      </ol>
    </div>
  );
}

type Act = (key: string, run: () => Promise<{ ok: boolean; message?: string }>) => void;

const STATUS_TONE: Record<string, "neutral" | "oa" | "paywall" | "accent"> = {
  complete: "oa",
  writing: "accent",
  awaiting_upload: "paywall",
  awaiting_approval: "paywall",
  failed: "paywall",
};

function TimelineDot({ status }: { status: string }) {
  const base = "relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-canvas";
  if (status === "complete") {
    return (
      <span className={cx(base, "bg-oa text-white")}>
        <CheckIcon className="size-4" strokeWidth={2.6} />
      </span>
    );
  }
  if (status === "writing") {
    return (
      <span className={cx(base, "bg-accent text-on-accent")}>
        <Loader silent className="text-sm" />
      </span>
    );
  }
  if (status === "awaiting_upload") {
    return (
      <span className={cx(base, "bg-paywall-bg text-paywall")}>
        <UploadIcon className="size-4" />
      </span>
    );
  }
  if (status === "awaiting_approval" || status === "failed") {
    return (
      <span className={cx(base, "bg-paywall-bg text-paywall")}>
        <AlertIcon className="size-4" />
      </span>
    );
  }
  if (status === "locked") {
    return (
      <span className={cx(base, "bg-sunken text-faint")}>
        <LockIcon className="size-3.5" />
      </span>
    );
  }
  return <span className={cx(base, "border-2 border-line-strong bg-surface")} />;
}

function SegmentRow({
  segment,
  last,
  documentId,
  projectId,
  finished,
  uploadKinds,
  pending,
  busy,
  act,
  onChanged,
}: {
  segment: ProgressSegment;
  last: boolean;
  documentId: string;
  projectId: string;
  finished: boolean;
  uploadKinds: UploadKind[];
  pending: boolean;
  busy: string | null;
  act: Act;
  onChanged: () => Promise<void>;
}) {
  const showUpload = !finished && segment.upload && (segment.status === "queued" || segment.status === "awaiting_upload");
  const waiting = segment.status === "awaiting_upload" || segment.status === "awaiting_approval";
  const locked = segment.status === "locked";
  const statusLabel = segment.status === "awaiting_upload" ? P.waitingFor(segment.label) : (P.segmentStatuses[segment.status as SegmentStatus] ?? segment.status);
  return (
    <li className="relative flex gap-3 pb-3">
      {!last && <span className="absolute bottom-0 left-4 top-8 w-0.5 -translate-x-1/2 bg-line" aria-hidden="true" />}
      <TimelineDot status={segment.status} />
      <div
        className={cx(
          "min-w-0 flex-1 rounded-2xl border bg-surface px-5 py-3 shadow-soft",
          waiting ? "border-paywall/40" : segment.status === "writing" ? "border-accent/40" : "border-line",
          locked && "bg-sunken/50 shadow-none",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className={cx("text-sm font-semibold", locked ? "text-faint" : "text-ink")}>
              {segment.label}
              {segment.label !== segment.title && <span className={cx("font-normal", locked ? "text-faint" : "text-muted")}> · {segment.title}</span>}
            </p>
            {segment.kind === "fit_upload" && <p className="text-[0.6875rem] text-faint">{P.yourChapter}</p>}
          </div>
          <Badge tone={STATUS_TONE[segment.status] ?? "neutral"}>
            <span aria-live={segment.status === "writing" ? "polite" : undefined}>{statusLabel}</span>
          </Badge>
        </div>
        {segment.error && segment.status !== "complete" && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-paywall">
            <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
            {segment.error}
          </p>
        )}
        {showUpload && (
          <UploadSlot segment={segment} documentId={documentId} projectId={projectId} uploadKinds={uploadKinds} pending={pending} busy={busy} act={act} onChanged={onChanged} />
        )}
        {segment.kind === "fit_upload" && segment.status === "complete" && <FitResults checks={segment.checks as FitChecks | null} />}
        {segment.role === "consistency" && segment.status === "complete" && <ConsistencyResults checks={segment.checks as ConsistencyChecks | null} />}
        {segment.status === "awaiting_upload" && !finished && <NeedsUpload segment={segment} documentId={documentId} pending={pending} busy={busy} act={act} />}
        {segment.status === "awaiting_approval" && !finished && (
          <>
            <p className="mt-2 text-xs text-muted">{P.approvalNeeds}</p>
            <Approval segment={segment} documentId={documentId} pending={pending} busy={busy} act={act} />
          </>
        )}
      </div>
    </li>
  );
}

/** Needs Input: what the chapter needs, and the way to carry on without it. */
function NeedsUpload({ segment, documentId, pending, busy, act }: { segment: ProgressSegment; documentId: string; pending: boolean; busy: string | null; act: Act }) {
  const formats = (segment.upload?.formats ?? []).join(", ").toUpperCase();
  return (
    <div className="mt-3 rounded-xl bg-sunken/70 px-3 py-2.5">
      <p className="text-xs font-semibold text-ink">{P.needsInputTitle}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-muted">
        <li>{segment.upload?.blocking === false ? P.needsUploadOptional : P.needsUpload(formats || "DOCX, PDF, TXT")}</li>
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => act(`placeholder:${segment.key}`, () => continueWithPlaceholderAction(documentId, segment.key))}>
          {busy === `placeholder:${segment.key}` ? <Loader label={P.placeholdering} showLabel /> : P.placeholder}
        </Button>
        <span className="text-[0.6875rem] text-faint">{P.placeholderHint}</span>
      </div>
    </div>
  );
}

function UploadSlot({
  segment,
  documentId,
  projectId,
  uploadKinds,
  pending,
  busy,
  act,
  onChanged,
}: {
  segment: ProgressSegment;
  documentId: string;
  projectId: string;
  uploadKinds: UploadKind[];
  pending: boolean;
  busy: string | null;
  act: Act;
  onChanged: () => Promise<void>;
}) {
  const [phase, setPhase] = useState<"idle" | "uploading" | "checking">("idle");
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const file = segment.files[0];
  const optional = segment.upload && !segment.upload.blocking;
  const kinds = uploadKinds;

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setError(null);
    const kind = kindFromName(chosen.name, chosen.type);
    if (!kind || !kinds.includes(kind)) {
      setError(isLegacyWord(chosen.name) ? UPLOADS_COPY.legacyWord : P.uploadFormats(kinds.join(", ").toUpperCase()));
      return;
    }
    setPhase("uploading");
    try {
      const sent = await sendProjectFile(projectId, chosen, { onPhase: setPhase, onProgress: setPercent });
      if (!sent.ok) {
        setError(sent.message);
        return;
      }
      const attached = await attachChapterUploadAction(documentId, segment.key, sent.fileId);
      if (!attached.ok) setError(attached.message);
      await onChanged();
    } catch (caught) {
      console.error(caught);
      setError(FULL_DOCUMENT_COPY.errors.generic);
    } finally {
      setPhase("idle");
    }
  }

  const idle = phase === "idle" && !pending;
  return (
    <div
      className={cx(
        "mt-3 rounded-2xl border-2 border-dashed px-4 py-4 transition-colors",
        dragging ? "border-accent bg-accent-soft/60" : "border-line-strong bg-sunken/50",
      )}
      onDragOver={(e) => {
        if (!idle) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (idle) void choose(e.dataTransfer.files?.[0]);
      }}
    >
      {segment.upload?.prompt && <p className="text-sm leading-relaxed text-ink">{segment.upload.prompt}</p>}
      {optional && <p className="mt-1 text-xs text-muted">{P.optionalUpload}</p>}
      {!file && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-sm text-muted">
          <UploadIcon className="size-4 text-accent" aria-hidden />
          {P.dropHere}
          <button type="button" className="font-semibold text-accent underline-offset-2 hover:underline disabled:opacity-60" disabled={!idle} onClick={() => inputRef.current?.click()}>
            {P.chooseFile}
          </button>
        </p>
      )}
      {file && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-ink">
          {file.status === "ready" ? <CheckIcon className="size-3.5 text-oa" /> : file.status === "failed" ? <AlertIcon className="size-3.5 text-paywall" /> : <Loader label={P.processing} />}
          {file.status === "ready" ? P.uploadReady(file.originalName) : file.status === "failed" ? (file.error ?? FULL_DOCUMENT_COPY.errors.noUpload) : `${file.originalName} · ${P.processing}`}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={acceptAttribute(kinds)}
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button type="button" size="sm" variant="secondary" disabled={phase !== "idle" || pending} onClick={() => inputRef.current?.click()}>
          {phase !== "idle" ? (
            <Loader label={phase === "uploading" ? `${P.uploading} ${percent}%` : P.processing} showLabel />
          ) : (
            <>
              <UploadIcon className="size-3.5" />
              {file ? P.replace : P.upload}
            </>
          )}
        </Button>
        {file && optional && (
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => act(`remove:${segment.key}`, () => removeChapterUploadAction(documentId, segment.key))}>
            {busy === `remove:${segment.key}` && <Loader silent />}
            {P.remove}
          </Button>
        )}
        <span className="text-[0.6875rem] text-faint">{P.uploadFormats(kinds.join(", ").toUpperCase())}</span>
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}

function FitResults({ checks }: { checks: FitChecks | null }) {
  if (!checks) return null;
  const F = P.fit;
  const rows: { ok: boolean; text: string }[] = [
    checks.required_sections_present
      ? { ok: true, text: F.sectionsPresent }
      : { ok: false, text: F.sectionsMissing(checks.missing_sections.join(", ")) },
    { ok: checks.section_order_matches, text: checks.section_order_matches ? F.orderOk : F.orderChanged },
    { ok: checks.tables_figures_captioned, text: checks.tables_figures_captioned ? F.captioned : F.notCaptioned },
    ...(checks.objectives_addressed === null ? [] : [{ ok: checks.objectives_addressed, text: checks.objectives_addressed ? F.objectivesOk : F.objectivesMissing }]),
  ];
  return (
    <div className="mt-3 rounded-xl bg-sunken/70 px-3 py-2.5">
      <p className="text-xs font-semibold text-ink">{P.fitTitle}</p>
      <ul className="mt-1.5 space-y-1">
        {rows.map((r) => (
          <li key={r.text} className="flex items-start gap-1.5 text-xs text-ink">
            {r.ok ? <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-oa" /> : <AlertIcon className="mt-0.5 size-3.5 shrink-0 text-paywall" />}
            {r.text}
          </li>
        ))}
      </ul>
      {checks.kept_original && <p className="mt-2 text-xs text-muted">{F.keptOriginal}</p>}
      {checks.suggestions.length > 0 && (
        <>
          <p className="mt-2 text-xs font-semibold text-ink">{F.suggestions}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-muted">
            {checks.suggestions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const PLACEHOLDERS_SHOWN = 12;

function ConsistencyResults({ checks }: { checks: ConsistencyChecks | null }) {
  if (!checks) return null;
  const fixed = checks.issues.filter((i) => i.fixed).length;
  const open = checks.issues.filter((i) => !i.fixed);
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-sunken/70 px-3 py-2.5 text-xs">
      <p className="font-semibold text-ink">{P.consistencyTitle}</p>
      {fixed > 0 && <p className="text-oa">{P.consistencyFixed(fixed)}</p>}
      {open.length > 0 && (
        <>
          <p className="font-semibold text-ink">{P.consistencyOpen}</p>
          <ul className="list-disc space-y-0.5 pl-4 text-muted">
            {open.map((i) => (
              <li key={i.problem}>{i.problem}</li>
            ))}
          </ul>
        </>
      )}
      {checks.placeholders.length > 0 && (
        <>
          <p className="font-semibold text-ink">{P.placeholdersTitle}</p>
          <p className="text-muted">
            {checks.placeholders.slice(0, PLACEHOLDERS_SHOWN).join(" · ")}
            {checks.placeholders.length > PLACEHOLDERS_SHOWN && ` ${P.placeholdersMore(checks.placeholders.length - PLACEHOLDERS_SHOWN)}`}
          </p>
        </>
      )}
    </div>
  );
}

function Approval({
  segment,
  documentId,
  pending,
  busy,
  act,
}: {
  segment: ProgressSegment;
  documentId: string;
  pending: boolean;
  busy: string | null;
  act: Act;
}) {
  const [preview, setPreview] = useState(false);
  const [asking, setAsking] = useState(false);
  const [instructions, setInstructions] = useState("");
  const left = Math.max(0, MAX_SEGMENT_REWRITES - segment.rewrites);
  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => act(`approve:${segment.key}`, () => approveSegmentAction(documentId, segment.key))} disabled={pending}>
          {busy === `approve:${segment.key}` ? <Loader label={P.approving} showLabel /> : P.approve}
        </Button>
        <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        {left > 0 && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setAsking((v) => !v)} disabled={pending}>
            {P.rewrite}
          </Button>
        )}
        {segment.content && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setPreview((v) => !v)}>
            {preview ? P.hidePreview : P.preview}
          </Button>
        )}
        <span className="text-[0.6875rem] text-faint">{left > 0 ? P.rewritesLeft(left) : P.noRewritesLeft}</span>
      </div>
      {asking && left > 0 && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const text = instructions.trim();
            if (!text) return;
            act(`rewrite:${segment.key}`, async () => {
              const result = await rewriteSegmentAction(documentId, segment.key, text);
              if (result.ok) {
                setAsking(false);
                setInstructions("");
              }
              return result;
            });
          }}
        >
          <label htmlFor={`rewrite-${segment.key}`} className="block text-xs font-semibold text-ink">
            {P.rewriteLabel}
          </label>
          <Textarea id={`rewrite-${segment.key}`} rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={P.rewritePlaceholder} maxLength={1000} />
          <Button type="submit" size="sm" disabled={pending || !instructions.trim()}>
            {busy === `rewrite:${segment.key}` ? <Loader label={P.rewriting} showLabel /> : P.rewriteSubmit}
          </Button>
        </form>
      )}
      {preview && segment.content && (
        <div className="max-h-[32rem] overflow-y-auto rounded-xl border border-line px-4 py-3">
          <OutputDocument markdown={segment.content} references={segment.references} />
        </div>
      )}
    </div>
  );
}
