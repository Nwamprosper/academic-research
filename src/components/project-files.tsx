"use client";

import { upload } from "@vercel/blob/client";
import { useCallback, useEffect, useId, useRef, useState, useTransition, type DragEvent } from "react";
import { confirmFileTextAction, deleteFileAction, retryFileAction, saveFileCiteAction, setFileRoleAction } from "@/lib/actions/uploads";
import { opensUpgradeScreen } from "@/lib/billing/locks";
import { WALLET_EVENT, type ReasonCode, type WalletSummary } from "@/lib/billing/types";
import { ERROR_COPY } from "@/lib/copy/loading";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import type { StorageMode } from "@/lib/uploads/blob";
import { acceptAttribute, formatBytes, isLegacyWord, kindFromName, type FileItem, type StorageSummary, type UploadKind } from "@/lib/uploads/kinds";
import { acceptedSummary } from "./add-materials-dialog";
import { AlertIcon, CheckIcon, ChevronDownIcon, DownloadIcon, FileTextIcon, UploadIcon } from "./icons";
import { Loader } from "./loader";
import { StorageBar } from "./storage-bar";
import { Badge, Button, buttonClass, cx } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

const C = UPLOADS_COPY;
const POLL_MS = 3_000;

/** Server-provided settings for uploads on Student and Pro. */
export type FilesConfig = {
  mode: StorageMode;
  kinds: UploadKind[];
  maxFileBytes: number;
  maxImageBytes: number;
  initialFiles: FileItem[];
  initialStorage: StorageSummary;
};

type LocalUpload = {
  key: string;
  name: string;
  bytes: number;
  phase: "preparing" | "uploading" | "checking" | "error";
  percent: number;
  error: string | null;
};

export type ProjectUploads = ReturnType<typeof useProjectUploads>;

const NO_UPLOADS: FilesConfig = {
  mode: "none",
  kinds: [],
  maxFileBytes: 0,
  maxImageBytes: 0,
  initialFiles: [],
  initialStorage: { usedBytes: 0, quotaBytes: 0 },
};

async function readError(response: Response): Promise<{ message: string; reason: ReasonCode | null }> {
  const body = (await response.json().catch(() => null)) as { error?: string; reason?: ReasonCode | null } | null;
  return { message: body?.error ?? C.errors.uploadFailed, reason: body?.reason ?? null };
}

/** Local development storage: sends the raw file to our route with progress (resolves once the server replied). */
function uploadLocal(fileId: string, file: File, contentType: string, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/uploads/${encodeURIComponent(fileId)}/local`);
    xhr.setRequestHeader("content-type", contentType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onloadend = () => resolve();
    xhr.send(file);
  });
}

export type SendResult = { ok: true; fileId: string } | { ok: false; message: string; reason: ReasonCode | null; fileId?: string };

/**
 * Uploads one file to a project: prepare, send (local route or private Blob) and complete. Processing
 * then runs in the background; callers poll for the file's status.
 */
type SendOptions = {
  onPhase?: (phase: "uploading" | "checking") => void;
  onProgress?: (percent: number) => void;
  /** A figure image: a new figure, or the replacement image of `figureId`. */
  figure?: { figureId?: string; kind?: "organogram" };
};

export async function sendProjectFile(projectId: string, file: File, on: SendOptions = {}): Promise<SendResult> {
  try {
    return await sendProjectFileOnce(projectId, file, on);
  } catch (error) {
    console.error(error);
    return { ok: false, message: C.errors.uploadFailed, reason: null };
  }
}

async function sendProjectFileOnce(projectId: string, file: File, on: SendOptions): Promise<SendResult> {
  const figure = on.figure ? { role: "figure", ...(on.figure.figureId ? { figureId: on.figure.figureId } : {}), ...(on.figure.kind ? { figureKind: on.figure.kind } : {}) } : {};
  const prepared = await fetch("/api/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "prepare", projectId, name: file.name, size: file.size, contentType: file.type, ...figure }),
  }).catch(() => null);
  if (!prepared?.ok) {
    const { message, reason } = prepared ? await readError(prepared) : { message: C.errors.uploadFailed, reason: null };
    return { ok: false, message, reason };
  }
  const { fileId, pathname, contentType, multipart, mode: uploadMode } = (await prepared.json()) as {
    fileId: string;
    pathname: string;
    contentType: string;
    multipart: boolean;
    mode: "blob" | "local";
  };

  on.onPhase?.("uploading");
  const onProgress = (percent: number) => on.onProgress?.(percent);
  if (uploadMode === "local") {
    // The local route verifies the file itself; the complete call below then only reports its status.
    await uploadLocal(fileId, file, contentType, onProgress);
  } else {
    try {
      await upload(pathname, file, {
        access: "private",
        handleUploadUrl: "/api/uploads",
        clientPayload: JSON.stringify({ fileId }),
        contentType,
        multipart,
        onUploadProgress: ({ percentage }) => onProgress(Math.round(percentage)),
      });
    } catch {
      // The complete call below marks the file failed (nothing stored, nothing charged).
    }
  }

  on.onPhase?.("checking");
  const completed = await fetch(`/api/uploads/${encodeURIComponent(fileId)}/complete`, { method: "POST" }).catch(() => null);
  if (!completed?.ok) {
    const { message } = completed ? await readError(completed) : { message: C.errors.uploadFailed };
    return { ok: false, message, reason: null, fileId };
  }
  return { ok: true, fileId };
}

function refreshWallet() {
  fetch("/api/wallet", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<WalletSummary>) : null))
    .then((wallet) => {
      if (wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: wallet }));
    })
    .catch(() => {});
}

/**
 * Upload state for one project (Student and Pro): the file list, storage, in-flight uploads and polling.
 * Shared by the "+" button of the next-step bar and the Files list, so both show the same progress.
 */
export function useProjectUploads(projectId: string, plan: string, filesConfig: FilesConfig | null) {
  const config = filesConfig ?? NO_UPLOADS;
  const { kinds } = config;
  const { openUpgrade } = useUpgradePrompt();
  const [files, setFiles] = useState(config.initialFiles);
  const [storage, setStorage] = useState(config.initialStorage);
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const readyIds = useRef(new Set(config.initialFiles.filter((f) => f.status === "ready").map((f) => f.id)));

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/uploads?projectId=${encodeURIComponent(projectId)}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;
    const data = (await response.json()) as { files: FileItem[]; storage: StorageSummary };
    const newlyReady = data.files.some((f) => f.status === "ready" && !readyIds.current.has(f.id));
    readyIds.current = new Set(data.files.filter((f) => f.status === "ready").map((f) => f.id));
    setFiles(data.files);
    setStorage(data.storage);
    if (newlyReady) refreshWallet();
  }, [projectId]);

  const busy = files.some((f) => f.status === "uploaded" || f.status === "processing") || uploads.some((u) => u.phase !== "error");
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  const patch = (key: string, change: Partial<LocalUpload>) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...change } : u)));

  async function uploadOne(file: File) {
    const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
    setUploads((list) => [...list, { key, name: file.name, bytes: file.size, phase: "preparing", percent: 0, error: null }]);
    const result = await sendProjectFile(projectId, file, {
      onPhase: (phase) => patch(key, { phase }),
      onProgress: (percent) => patch(key, { percent }),
    });
    if (!result.ok) {
      patch(key, { phase: "error", error: result.message });
      if (result.reason && opensUpgradeScreen(result.reason)) openUpgrade({ reason: result.reason });
      if (result.fileId) await refresh();
      return;
    }
    await refresh();
    setUploads((list) => list.filter((u) => u.key !== key));
  }

  function addFiles(list: FileList | File[]) {
    setNotice(null);
    for (const file of Array.from(list)) {
      const kind = kindFromName(file.name, file.type);
      if (!kind || !kinds.includes(kind)) {
        const key = `${file.name}-${Math.random().toString(36).slice(2)}`;
        const error = isLegacyWord(file.name) ? C.legacyWord : (C.reasons.TYPE_NOT_ALLOWED ?? null);
        setUploads((u) => [...u, { key, name: file.name, bytes: file.size, phase: "error", percent: 0, error }]);
        continue;
      }
      void uploadOne(file);
    }
  }

  return {
    config,
    files,
    setFiles,
    storage,
    uploads,
    setUploads,
    notice,
    setNotice,
    refresh,
    addFiles,
    /** Uploads are part of the plan (Student and Pro). */
    enabled: filesConfig !== null,
    configured: filesConfig !== null && config.mode !== "none",
  };
}

/** "Accepted: PDF, Images …" and "Up to 25 MB per document …" for a plan's upload kinds. */
/** Files list (Student and Pro), shown in the next-step bar's optional area: drop zone, progress, checks and files. */
export function ProjectFiles({ uploads: state, className }: { uploads: ProjectUploads; className?: string }) {
  const { config, files, setFiles, storage, uploads, setUploads, notice, setNotice, refresh, addFiles, configured } = state;
  const devStorage = config.mode === "local" && process.env.NODE_ENV !== "production";
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDragging(false);
    if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
  }

  const accepted = acceptedSummary(config);

  return (
    <section id="files" aria-labelledby={`${hintId}-title`} className={cx("scroll-mt-20", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 max-w-xl items-start gap-2.5">
          <UploadIcon className="mt-0.5 size-4 shrink-0 text-accent" />
          <div className="min-w-0">
            <h3 id={`${hintId}-title`} className="text-sm font-semibold text-ink">
              {C.title}
            </h3>
            <p className="text-xs text-muted">{C.intro}</p>
          </div>
        </div>
        {configured && <StorageBar storage={storage} className="w-full sm:w-48" />}
      </div>

      {!configured ? (
        <p role="status" className="mt-4 rounded-xl bg-sunken px-4 py-3 text-sm text-muted">
          {C.notSetUp}
        </p>
      ) : (
        <>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cx(
              "mt-3 rounded-2xl border border-dashed px-4 py-3.5 text-center transition-colors motion-reduce:transition-none",
              dragging ? "border-accent bg-accent-soft" : "border-line-strong bg-surface",
            )}
          >
            <p className="text-sm text-ink">
              {dragging ? (
                C.dropActive
              ) : (
                <>
                  {C.dropHere}{" "}
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    aria-describedby={hintId}
                    className="font-semibold text-accent underline-offset-2 hover:underline"
                  >
                    {C.choose}
                  </button>
                </>
              )}
            </p>
            <div id={hintId} className="mt-1 space-y-0.5 text-xs text-faint">
              <p>{accepted.types}</p>
              <p>{accepted.sizes}</p>
            </div>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={acceptAttribute(config.kinds)}
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-faint">
            {C.privacy}{" "}
            <a href="/privacy" className="font-semibold text-accent-ink hover:underline">
              {C.privacyLink}
            </a>
          </p>
          {devStorage && <p className="mt-1 text-xs text-faint">{C.devStorage}</p>}
        </>
      )}

      {notice && (
        <p role="status" className="mt-3 text-xs text-muted">
          {notice}
        </p>
      )}

      {(uploads.length > 0 || files.length > 0) && (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {uploads.map((u) => (
            <UploadRow key={u.key} upload={u} onDismiss={() => setUploads((list) => list.filter((x) => x.key !== u.key))} />
          ))}
          {files.map((file) => (
            <FileRow
              key={file.id}
              file={file}
              onChanged={refresh}
              onNotice={setNotice}
              onRemoved={(id) => {
                setFiles((list) => list.filter((f) => f.id !== id));
                setNotice(C.removed);
                void refresh();
              }}
            />
          ))}
        </ul>
      )}
      {configured && !uploads.length && !files.length && <p className="mt-3 text-xs text-faint">{C.empty}</p>}
    </section>
  );
}

function UploadRow({ upload, onDismiss }: { upload: LocalUpload; onDismiss: () => void }) {
  const label =
    upload.phase === "uploading" ? C.uploading(upload.percent) : upload.phase === "checking" ? C.checking : upload.phase === "preparing" ? C.status.pending : C.status.failed;
  return (
    <li className="flex items-start gap-3 py-3">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-faint">
        {upload.phase === "error" ? <AlertIcon className="size-4 text-danger" /> : <Loader silent className="text-xs" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 truncate text-sm font-medium text-ink">{upload.name}</p>
          <span aria-live="polite">
            <Badge tone={upload.phase === "error" ? "paywall" : upload.phase === "preparing" ? "neutral" : "accent"}>{label}</Badge>
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted">{formatBytes(upload.bytes)}</p>
        {upload.phase === "uploading" && (
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
            <div className="h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${upload.percent}%` }} />
          </div>
        )}
        {upload.error && (
          <p role="alert" className="mt-1 text-xs text-danger">
            {upload.error}
          </p>
        )}
      </div>
      {upload.phase === "error" && (
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          {C.cancel}
        </Button>
      )}
    </li>
  );
}

function statusTone(status: FileItem["status"]): "neutral" | "oa" | "paywall" | "accent" {
  if (status === "ready") return "oa";
  if (status === "failed") return "paywall";
  if (status === "processing" || status === "uploaded") return "accent";
  return "neutral";
}

/** "Cited as ..." line and the small form where the student confirms or edits a document's citation details. */
function CiteDetails({ file, onNotice, onChanged }: { file: FileItem; onNotice: (message: string | null) => void; onChanged: () => Promise<void> }) {
  const K = C.cite;
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const cite = file.cite;
  const known = Boolean(cite?.title && cite.authors.length && cite.year);
  const [title, setTitle] = useState(cite?.title ?? "");
  const [authors, setAuthors] = useState((cite?.authors ?? []).join("\n"));
  const [year, setYear] = useState(cite?.year ? String(cite.year) : "");
  const [source, setSource] = useState(cite?.source ?? "");
  const [doi, setDoi] = useState(cite?.doi ?? "");
  const formId = useId();
  const surname = (name: string) => (name.includes(",") ? name.split(",")[0] : (name.trim().split(" ").pop() ?? name)).trim();
  const label = known && cite ? `${cite.authors.length > 2 ? `${surname(cite.authors[0])} et al.` : cite.authors.map(surname).join(" and ")} (${cite.year})` : K.unpublished;

  function save() {
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await saveFileCiteAction(file.id, { title, authors, year, source, doi });
        onNotice(result.ok ? null : result.message);
        if (result.ok) setOpen(false);
        await onChanged();
      } catch (error) {
        console.error(error);
        onNotice(ERROR_COPY.action);
      }
    });
  }

  const field = "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink";
  return (
    <div className="mt-2">
      <p className="text-xs text-muted">
        {K.citedAs(label)}{" "}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={formId} className="font-semibold text-accent hover:underline">
          {known || cite?.confirmed ? K.edit : K.add}
        </button>
      </p>
      {open && (
        <div id={formId} className="mt-2 grid gap-2 rounded-xl border border-line bg-sunken p-3 sm:grid-cols-2">
          <p className="text-xs text-faint sm:col-span-2">{known ? K.note : `${K.prompt} ${K.note}`}</p>
          <label className="text-xs font-medium text-ink sm:col-span-2">
            {K.title}
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} className={field} />
          </label>
          <label className="text-xs font-medium text-ink">
            {K.authors}
            <textarea value={authors} onChange={(e) => setAuthors(e.target.value)} rows={3} maxLength={600} className={field} />
          </label>
          <div className="grid gap-2">
            <label className="text-xs font-medium text-ink">
              {K.year}
              <input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" className={field} />
            </label>
            <label className="text-xs font-medium text-ink">
              {K.source}
              <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={300} className={field} />
            </label>
          </div>
          <label className="text-xs font-medium text-ink sm:col-span-2">
            {K.doi}
            <input value={doi} onChange={(e) => setDoi(e.target.value)} maxLength={200} className={field} />
          </label>
          <div className="sm:col-span-2">
            <Button variant="secondary" size="sm" onClick={save} disabled={pending} aria-busy={pending}>
              {pending && <Loader silent className="text-xs" />}
              {K.save}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function FileRow({
  file,
  onChanged,
  onNotice,
  onRemoved,
}: {
  file: FileItem;
  onChanged: () => Promise<void>;
  onNotice: (message: string | null) => void;
  onRemoved: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmed, setConfirmed] = useState(file.userConfirmedText);
  const [pending, startTransition] = useTransition();
  const previewId = useId();
  const working = file.status === "uploaded" || file.status === "processing";

  const meta = [C.kindShort[file.kind], formatBytes(file.bytes), file.pages ? C.pages(file.pages) : null]
    .filter(Boolean)
    .join(" · ");

  const [doing, setDoing] = useState<"retry" | "remove" | "guide" | "confirm" | null>(null);

  function run(kind: NonNullable<typeof doing>, work: () => Promise<void>, onFail?: () => void) {
    if (pending) return;
    setDoing(kind);
    startTransition(async () => {
      try {
        await work();
      } catch (error) {
        console.error(error);
        onFail?.();
        onNotice(ERROR_COPY.action);
      }
    });
  }

  function retry() {
    run("retry", async () => {
      const result = await retryFileAction(file.id);
      onNotice(result.ok ? null : result.message);
      await onChanged();
    });
  }

  function remove() {
    run("remove", async () => {
      const result = await deleteFileAction(file.id);
      setConfirming(false);
      if (result.ok) onRemoved(file.id);
      else onNotice(result.message);
    });
  }

  const guide = file.role === "format_guide";

  function toggleGuide() {
    run("guide", async () => {
      const result = await setFileRoleAction(file.id, guide ? "material" : "format_guide");
      onNotice(result.ok ? null : result.message);
      await onChanged();
    });
  }

  function toggleConfirmed(value: boolean) {
    setConfirmed(value);
    run(
      "confirm",
      async () => {
        const result = await confirmFileTextAction(file.id, value);
        if (!result.ok) {
          setConfirmed(!value);
          onNotice(result.message);
        }
      },
      () => setConfirmed(!value),
    );
  }

  const spinning = (kind: NonNullable<typeof doing>) => pending && doing === kind;

  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-ink" aria-hidden>
          {working ? <Loader silent className="text-xs" /> : <FileTextIcon className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="min-w-0 truncate text-sm font-medium text-ink">{file.name}</p>
            <Badge tone={statusTone(file.status)}>
              {file.status === "ready" && <CheckIcon className="size-3" />}
              {C.status[file.status]}
            </Badge>
            {guide && <Badge tone="accent">{C.formatGuide.badge}</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-muted">{meta}</p>
          {file.error && (
            <p role="alert" className="mt-1 text-xs text-danger">
              {file.error}
            </p>
          )}
          {file.status === "ready" && !file.indexed && <p className="mt-1 text-xs text-faint">{C.notIndexed}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {file.retryable && (
            <Button variant="secondary" size="sm" onClick={retry} disabled={pending} aria-busy={spinning("retry")}>
              {spinning("retry") && <Loader silent className="text-xs" />}
              {C.retry}
            </Button>
          )}
          {file.status !== "pending" && file.status !== "failed" && (
            <a href={`/api/files/${file.id}`} className={buttonClass("ghost", "sm")} aria-label={`${C.download}: ${file.name}`}>
              <DownloadIcon className="size-4" />
            </a>
          )}
          {!confirming && !working && (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)} disabled={pending}>
              {C.remove}
            </Button>
          )}
        </div>
      </div>

      {confirming && (
        <div role="alertdialog" aria-label={C.remove} className="animate-fade-up mt-2 rounded-xl bg-danger-bg px-3 py-2.5 motion-reduce:animate-none">
          <p className="text-sm text-ink">{C.removeConfirm(file.name)}</p>
          <div className="mt-2 flex gap-2">
            <Button variant="danger" size="sm" onClick={remove} disabled={pending}>
              {spinning("remove") && <Loader silent className="text-xs" />}
              {C.removeYes}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={pending}>
              {C.cancel}
            </Button>
          </div>
        </div>
      )}

      {file.status === "ready" && (
        <div className="mt-2 pl-11">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={previewId}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
            >
              {open ? C.hideText : C.checkText}
              <ChevronDownIcon className={cx("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
            </button>
            <button
              type="button"
              role="switch"
              onClick={toggleGuide}
              disabled={pending}
              aria-checked={guide}
              title={guide ? C.formatGuide.stop : C.formatGuide.use}
              className="group inline-flex items-center gap-2 text-xs font-semibold text-ink disabled:opacity-60"
            >
              <span
                className={cx(
                  "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors motion-reduce:transition-none",
                  guide ? "bg-accent" : "bg-line-strong group-hover:bg-faint",
                )}
                aria-hidden
              >
                <span className={cx("size-4 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none", guide ? "translate-x-4.5" : "translate-x-0.5")} />
              </span>
              {C.formatGuide.use}
              {spinning("guide") && <Loader silent className="text-xs" />}
            </button>
          </div>
          {guide && <p className="mt-1 text-xs text-muted">{C.formatGuide.note}</p>}
          {file.role === "material" && file.kind !== "image" && file.kind !== "csv" && file.kind !== "xlsx" && <CiteDetails file={file} onNotice={onNotice} onChanged={onChanged} />}
          {open && (
            <div id={previewId} className="mt-2 rounded-xl border border-line bg-sunken p-3">
              {file.kind === "image" && <p className="mb-2 text-xs font-medium text-ink">{C.imageNotice}</p>}
              <p className="text-xs text-faint">{C.previewNote}</p>
              {file.preview ? (
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-ink">{file.preview}</pre>
              ) : (
                <p className="mt-2 text-xs text-muted">{C.noPreview}</p>
              )}
              <label className="mt-3 flex items-center gap-2 text-xs font-medium text-ink">
                <input type="checkbox" checked={confirmed} onChange={(e) => toggleConfirmed(e.target.checked)} disabled={pending} className="size-4 accent-[var(--accent)]" />
                {C.textLooksRight}
                {spinning("confirm") && <Loader silent className="text-xs" />}
              </label>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
