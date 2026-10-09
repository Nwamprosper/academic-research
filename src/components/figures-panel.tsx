"use client";

import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { deleteFigureAction, listFiguresAction, saveFigureAction } from "@/lib/actions/figures";
import { opensUpgradeScreen } from "@/lib/billing/locks";
import { FIGURES_COPY } from "@/lib/copy/figures";
import { captionsDiffer, MAX_CAPTION, MAX_CREDIT, MAX_FIGURES, MAX_PLACEMENT, usableFigure, type FigureItem } from "@/lib/figures/types";
import { AlertIcon, CameraIcon, CheckIcon } from "./icons";
import { Loader } from "./loader";
import { sendProjectFile, type ProjectUploads } from "./project-files";
import { Badge, Button, cx, Input, Textarea } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

const C = FIGURES_COPY;
const POLL_MS = 3_000;
const ACCEPT = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";

/** Server data for the Figures panel (Student and Pro). */
export type FiguresConfig = {
  initial: FigureItem[];
  /** Chapters of the project's document, for "Chapter" choices. */
  chapters: number;
  /** An industrial training report: shows the workplace reminder. */
  siwes: boolean;
};

type Sending = { key: string; name: string; percent: number; error: string | null; figureId?: string };

/** Uploaded images placed in the documents: caption, credit, rights, chapter, replace and remove. */
export function FiguresPanel({ projectId, uploads, config, className }: { projectId: string; uploads: ProjectUploads; config: FiguresConfig; className?: string }) {
  const { openUpgrade } = useUpgradePrompt();
  const [figures, setFigures] = useState(config.initial);
  const [sending, setSending] = useState<Sending[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const maxMb = Math.round(uploads.config.maxImageBytes / (1024 * 1024));

  const refresh = useCallback(async () => {
    const list = await listFiguresAction(projectId).catch(() => null);
    if (list) setFigures(list);
  }, [projectId]);

  const busy = figures.some((f) => f.status === "processing" || f.replacing) || sending.some((s) => !s.error);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  async function send(file: File, figureId?: string) {
    const key = `${file.name}-${Math.random().toString(36).slice(2)}`;
    const patch = (change: Partial<Sending>) => setSending((list) => list.map((s) => (s.key === key ? { ...s, ...change } : s)));
    setSending((list) => [...list, { key, name: file.name, percent: 0, error: null, figureId }]);
    const result = await sendProjectFile(projectId, file, { figure: { figureId }, onProgress: (percent) => patch({ percent }) });
    if (!result.ok) {
      patch({ error: result.message });
      if (result.reason && opensUpgradeScreen(result.reason)) openUpgrade({ reason: result.reason });
    } else {
      setSending((list) => list.filter((s) => s.key !== key));
    }
    await Promise.all([refresh(), uploads.refresh()]);
  }

  function addFiles(list: FileList) {
    setNotice(null);
    const room = MAX_FIGURES - figures.length - sending.filter((s) => !s.error && !s.figureId).length;
    const files = Array.from(list);
    if (files.length > room) setNotice(C.errors.tooMany(MAX_FIGURES));
    for (const file of files.slice(0, Math.max(0, room))) void send(file);
  }

  if (!uploads.configured) return null;

  return (
    <section aria-labelledby={titleId} className={className}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 max-w-xl items-start gap-2.5">
          <CameraIcon className="mt-0.5 size-4 shrink-0 text-accent" />
          <div className="min-w-0">
            <h3 id={titleId} className="text-sm font-semibold text-ink">
              {C.title} <span className="font-normal tabular-nums text-faint">{C.count(figures.length, MAX_FIGURES)}</span>
            </h3>
            <p className="text-xs text-muted">{C.intro}</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()} disabled={figures.length >= MAX_FIGURES}>
          {C.add}
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      <div className="mt-2 space-y-0.5 text-xs text-faint">
        <p>{C.limits(MAX_FIGURES, maxMb)}</p>
        <p>{C.privacy}</p>
      </div>
      {config.siwes && <p className="mt-2 rounded-xl bg-sunken px-3 py-2 text-xs leading-relaxed text-muted">{C.siwesReminder}</p>}
      {notice && (
        <p role="status" className="mt-3 text-xs text-muted">
          {notice}
        </p>
      )}

      {sending.length > 0 && (
        <ul className="mt-3 space-y-2">
          {sending.map((s) => (
            <li key={s.key} className="flex items-center gap-3 rounded-xl bg-sunken/60 px-3 py-2 text-xs">
              {s.error ? <AlertIcon className="size-4 shrink-0 text-danger" /> : <Loader silent className="text-xs" />}
              <span className="min-w-0 flex-1 truncate text-ink">{s.name}</span>
              {s.error ? (
                <>
                  <span role="alert" className="text-danger">
                    {s.error}
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => setSending((list) => list.filter((x) => x.key !== s.key))}>
                    {C.cancel}
                  </Button>
                </>
              ) : (
                <span className="tabular-nums text-muted">{s.percent < 100 ? `${C.adding} ${s.percent}%` : C.processing}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {figures.length > 0 ? (
        <ul className="mt-4 space-y-4">
          {figures.map((figure) => (
            <FigureCard
              key={figure.id}
              figure={figure}
              chapters={config.chapters}
              onReplace={(file) => void send(file, figure.id)}
              onSaved={refresh}
              onRemoved={(id) => {
                setFigures((list) => list.filter((f) => f.id !== id));
                void uploads.refresh();
              }}
            />
          ))}
        </ul>
      ) : (
        !sending.length && <p className="mt-3 text-xs text-faint">{C.empty}</p>
      )}
    </section>
  );
}

function FigureCard({
  figure,
  chapters,
  onReplace,
  onSaved,
  onRemoved,
}: {
  figure: FigureItem;
  chapters: number;
  onReplace: (file: File) => void;
  onSaved: () => Promise<void>;
  onRemoved: (id: string) => void;
}) {
  const [caption, setCaption] = useState(figure.caption || figure.suggestedCaption || "");
  const [credit, setCredit] = useState(figure.credit ?? "");
  const [rights, setRights] = useState(figure.rightsConfirmed);
  const [chapter, setChapter] = useState<number | null>(figure.chapter);
  const [placement, setPlacement] = useState(figure.placement ?? "");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const replaceRef = useRef<HTMLInputElement>(null);
  const id = useId();

  const dirty =
    caption !== figure.caption ||
    !figure.captionConfirmed ||
    credit !== (figure.credit ?? "") ||
    rights !== figure.rightsConfirmed ||
    chapter !== figure.chapter ||
    placement !== (figure.placement ?? "");
  const ready = usableFigure(figure) && !dirty;
  const working = figure.status === "processing" || figure.replacing;
  const differs = captionsDiffer(caption, figure.suggestedCaption);

  function save() {
    setMessage(null);
    startTransition(async () => {
      const result = await saveFigureAction(figure.id, {
        caption,
        credit: credit.trim() || null,
        rightsConfirmed: rights,
        chapter,
        placement: placement.trim() || null,
      }).catch(() => ({ ok: false as const, message: C.errors.saveFailed }));
      setMessage(result.ok ? { text: C.saved, error: false } : { text: result.message, error: true });
      if (result.ok) await onSaved();
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteFigureAction(figure.id).catch(() => ({ ok: false as const, message: C.errors.removeFailed }));
      if (result.ok) onRemoved(figure.id);
      else setMessage({ text: result.message, error: true });
      setConfirming(false);
    });
  }

  return (
    <li className="rounded-2xl border border-line bg-surface p-3 sm:p-4">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="sm:w-40 sm:shrink-0">
          {figure.src ? (
            // eslint-disable-next-line @next/next/no-img-element -- private, owner-only image route
            <img src={figure.src} alt={figure.caption || C.title} className="h-auto max-h-40 w-full rounded-lg object-contain ring-1 ring-line" />
          ) : (
            <div className="grid h-28 place-items-center rounded-lg border border-dashed border-line-strong text-xs text-faint">
              {figure.status === "processing" ? <Loader silent className="text-xs" /> : C.placeholder}
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5" aria-live="polite">
            {working ? (
              <Badge tone="accent">{figure.replacing ? C.replacing : C.processing}</Badge>
            ) : figure.status === "failed" ? (
              <Badge tone="paywall">{figure.error ?? C.errors.processingFailed}</Badge>
            ) : ready ? (
              <Badge tone="oa">
                <CheckIcon className="size-3" />
                {C.ready}
              </Badge>
            ) : (
              <Badge tone="neutral">{C.needsDetails}</Badge>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          {figure.warnings.length > 0 && (
            <ul className="space-y-1">
              {figure.warnings.map((w) => (
                <li key={w} className="flex items-start gap-1.5 text-xs leading-snug text-muted">
                  <AlertIcon className="mt-0.5 size-3.5 shrink-0 text-paywall" />
                  {C.warnings[w]}
                </li>
              ))}
            </ul>
          )}

          <div>
            <label htmlFor={`${id}-caption`} className="block text-xs font-semibold text-ink">
              {C.caption}
            </label>
            <Textarea
              id={`${id}-caption`}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={MAX_CAPTION}
              rows={2}
              aria-describedby={`${id}-caption-hint`}
              className="mt-1 text-sm"
            />
            <p id={`${id}-caption-hint`} className="mt-1 text-xs text-faint">
              {C.captionHint}
            </p>
            {figure.suggestedCaption && figure.suggestedCaption !== caption && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                <span>{C.suggested(figure.suggestedCaption)}</span>
                <button type="button" onClick={() => setCaption(figure.suggestedCaption!)} className="font-semibold text-accent hover:underline">
                  {C.useSuggestion}
                </button>
              </p>
            )}
            {differs && <p className="mt-1 text-xs text-paywall">{C.suggestionDiffers}</p>}
          </div>

          <div>
            <label htmlFor={`${id}-credit`} className="block text-xs font-semibold text-ink">
              {C.credit}
            </label>
            <Input id={`${id}-credit`} value={credit} onChange={(e) => setCredit(e.target.value)} maxLength={MAX_CREDIT} className="mt-1" aria-describedby={`${id}-credit-hint`} />
            <p id={`${id}-credit-hint`} className="mt-1 text-xs text-faint">
              {C.creditHint}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <div>
              <label htmlFor={`${id}-chapter`} className="block text-xs font-semibold text-ink">
                {C.chapter}
              </label>
              <select
                id={`${id}-chapter`}
                value={chapter ?? ""}
                onChange={(e) => setChapter(e.target.value ? Number(e.target.value) : null)}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
              >
                <option value="">{C.anyChapter}</option>
                {Array.from({ length: chapters }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {C.chapterOption(n)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-placement`} className="block text-xs font-semibold text-ink">
                {C.placement}
              </label>
              <Input
                id={`${id}-placement`}
                value={placement}
                onChange={(e) => setPlacement(e.target.value)}
                maxLength={MAX_PLACEMENT}
                placeholder={C.placementHint}
                className="mt-1"
              />
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs leading-snug text-ink">
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-accent" />
            {C.rights}
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={save} disabled={pending || !caption.trim() || !rights}>
              {pending ? C.saving : C.save}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => replaceRef.current?.click()} disabled={working} title={C.replaceHint}>
              {C.replace}
            </Button>
            <input
              ref={replaceRef}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onReplace(file);
                e.target.value = "";
              }}
            />
            {confirming ? (
              <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                {C.removeConfirm}
                <Button variant="ghost" size="sm" onClick={remove} disabled={pending} className="text-danger">
                  {C.removeYes}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                  {C.cancel}
                </Button>
              </span>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
                {C.remove}
              </Button>
            )}
          </div>
          {!ready && !working && figure.status === "ready" && <p className="text-xs text-faint">{C.needsDetails}</p>}
          {message && (
            <p role={message.error ? "alert" : "status"} className={cx("text-xs", message.error ? "text-danger" : "text-muted")}>
              {message.text}
            </p>
          )}
        </div>
      </div>
    </li>
  );
}
