"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  approveSegmentAction,
  attachChapterUploadAction,
  cancelDocumentAction,
  removeChapterUploadAction,
  retryDocumentAction,
  rewriteSegmentAction,
} from "@/lib/actions/full-document";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import type { StoredReference } from "@/lib/generation/types";
import type { ConsistencyChecks, DocumentStatus, FitChecks, SegmentStatus } from "@/lib/full-document/types";
import { FINISHED_STATUSES, MAX_SEGMENT_REWRITES } from "@/lib/full-document/types";
import { acceptAttribute, kindFromName, type UploadKind } from "@/lib/uploads/kinds";
import { AlertIcon, CheckIcon, UploadIcon } from "./icons";
import { Loader } from "./loader";
import { OutputDocument } from "./output-document";
import { sendProjectFile } from "./project-files";
import { Badge, Button, FormMessage, Textarea, cx } from "./ui";

const P = FULL_DOCUMENT_COPY.progress;
const POLL_MS = 4_000;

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
  outputId: string | null;
  segments: ProgressSegment[];
};

/** Live progress of a full document: the step list, chapter uploads, checks, approvals and the controls. */
export function FullDocumentProgress({
  initial,
  uploadKinds,
  labels,
}: {
  initial: ProgressView;
  /** Upload kinds the plan allows for chapter files. */
  uploadKinds: UploadKind[];
  /** Segment key → "Chapter Three" etc. (computed on the server). */
  labels: Record<string, string>;
}) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const finished = FINISHED_STATUSES.has(view.status);
  const lastStatus = useRef(initial.status);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/documents/${encodeURIComponent(view.id)}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;
    const data = (await response.json()) as Omit<ProgressView, "segments"> & { segments: Omit<ProgressSegment, "label">[] };
    setView({ ...data, segments: data.segments.map((s) => ({ ...s, label: labels[s.key] ?? s.title })) });
    if (data.status !== lastStatus.current) {
      lastStatus.current = data.status;
      if (FINISHED_STATUSES.has(data.status)) router.refresh();
    }
  }, [view.id, labels, router]);

  useEffect(() => {
    if (finished) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [finished, refresh]);

  function act(run: () => Promise<{ ok: boolean; message?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await run();
      if (!result.ok) setError(result.message ?? FULL_DOCUMENT_COPY.errors.generic);
      await refresh();
    });
  }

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
            <Button type="button" size="sm" onClick={() => act(() => retryDocumentAction(view.id))} disabled={pending}>
              {pending ? <Loader label={P.retrying} showLabel /> : P.tryAgain}
            </Button>
          )}
          {!finished && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                if (window.confirm(P.cancelConfirm)) act(() => cancelDocumentAction(view.id));
              }}
            >
              {P.cancel}
            </Button>
          )}
        </div>
      </div>
      {view.status === "failed" && view.error && <FormMessage error={view.error} />}
      {error && <FormMessage error={error} />}
      {!finished && <p className="text-xs text-faint">{P.updated}</p>}

      <ol className="space-y-2">
        {view.segments.map((segment) => (
          <SegmentRow
            key={segment.id}
            segment={segment}
            documentId={view.id}
            projectId={view.projectId}
            finished={finished}
            uploadKinds={uploadKinds}
            pending={pending}
            act={act}
            onChanged={refresh}
          />
        ))}
      </ol>
    </div>
  );
}

const STATUS_TONE: Record<string, "neutral" | "oa" | "paywall" | "accent"> = {
  complete: "oa",
  writing: "accent",
  awaiting_upload: "paywall",
  awaiting_approval: "paywall",
  failed: "paywall",
};

function SegmentRow({
  segment,
  documentId,
  projectId,
  finished,
  uploadKinds,
  pending,
  act,
  onChanged,
}: {
  segment: ProgressSegment;
  documentId: string;
  projectId: string;
  finished: boolean;
  uploadKinds: UploadKind[];
  pending: boolean;
  act: (run: () => Promise<{ ok: boolean; message?: string }>) => void;
  onChanged: () => Promise<void>;
}) {
  const showUpload = !finished && segment.upload && (segment.status === "queued" || segment.status === "awaiting_upload");
  const waiting = segment.status === "awaiting_upload" || segment.status === "awaiting_approval";
  return (
    <li className={cx("rounded-2xl border bg-surface px-5 py-3 shadow-soft", waiting ? "border-paywall/40" : "border-line")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">
            {segment.label}
            {segment.label !== segment.title && <span className="font-normal text-muted"> · {segment.title}</span>}
          </p>
          {segment.kind === "fit_upload" && <p className="text-[0.6875rem] text-faint">{P.yourChapter}</p>}
        </div>
        <span className="flex items-center gap-1.5">
          {segment.status === "writing" && <Loader label={P.segmentStatuses.writing} />}
          <Badge tone={STATUS_TONE[segment.status] ?? "neutral"}>{P.segmentStatuses[segment.status as SegmentStatus] ?? segment.status}</Badge>
        </span>
      </div>
      {segment.error && segment.status !== "complete" && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-paywall">
          <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
          {segment.error}
        </p>
      )}
      {showUpload && (
        <UploadSlot segment={segment} documentId={documentId} projectId={projectId} uploadKinds={uploadKinds} pending={pending} act={act} onChanged={onChanged} />
      )}
      {segment.kind === "fit_upload" && segment.status === "complete" && <FitResults checks={segment.checks as FitChecks | null} />}
      {segment.role === "consistency" && segment.status === "complete" && <ConsistencyResults checks={segment.checks as ConsistencyChecks | null} />}
      {segment.status === "awaiting_approval" && !finished && <Approval segment={segment} documentId={documentId} pending={pending} act={act} />}
    </li>
  );
}

function UploadSlot({
  segment,
  documentId,
  projectId,
  uploadKinds,
  pending,
  act,
  onChanged,
}: {
  segment: ProgressSegment;
  documentId: string;
  projectId: string;
  uploadKinds: UploadKind[];
  pending: boolean;
  act: (run: () => Promise<{ ok: boolean; message?: string }>) => void;
  onChanged: () => Promise<void>;
}) {
  const [phase, setPhase] = useState<"idle" | "uploading" | "checking">("idle");
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const file = segment.files[0];
  const optional = segment.upload && !segment.upload.blocking;
  const kinds = uploadKinds;

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setError(null);
    const kind = kindFromName(chosen.name, chosen.type);
    if (!kind || !kinds.includes(kind)) {
      setError(P.uploadFormats(kinds.join(", ").toUpperCase()));
      return;
    }
    setPhase("uploading");
    const sent = await sendProjectFile(projectId, chosen, { onPhase: setPhase, onProgress: setPercent });
    setPhase("idle");
    if (!sent.ok) {
      setError(sent.message);
      return;
    }
    const attached = await attachChapterUploadAction(documentId, segment.key, sent.fileId);
    if (!attached.ok) setError(attached.message);
    await onChanged();
  }

  return (
    <div className="mt-3 rounded-xl bg-sunken/70 px-3 py-2.5">
      {segment.upload?.prompt && <p className="text-xs leading-relaxed text-ink">{segment.upload.prompt}</p>}
      {optional && <p className="mt-1 text-xs text-muted">{P.optionalUpload}</p>}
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
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => act(() => removeChapterUploadAction(documentId, segment.key))}>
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
  act,
}: {
  segment: ProgressSegment;
  documentId: string;
  pending: boolean;
  act: (run: () => Promise<{ ok: boolean; message?: string }>) => void;
}) {
  const [preview, setPreview] = useState(false);
  const [asking, setAsking] = useState(false);
  const [instructions, setInstructions] = useState("");
  const left = Math.max(0, MAX_SEGMENT_REWRITES - segment.rewrites);
  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => act(() => approveSegmentAction(documentId, segment.key))} disabled={pending}>
          {pending ? <Loader label={P.approving} showLabel /> : P.approve}
        </Button>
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
            act(async () => {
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
            {pending ? <Loader label={P.rewriting} showLabel /> : P.rewriteSubmit}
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
