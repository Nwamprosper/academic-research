"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CitationStyleId } from "@/lib/ai/citations";
import type { LockState } from "@/lib/billing/locks";
import type { ReasonCode } from "@/lib/billing/types";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import {
  MAX_CHANGE_LENGTH,
  MAX_CORRECTION_ITEMS,
  MAX_LOCATE_TEXT_LENGTH,
  MAX_PHOTOS_PER_READ,
  MAX_ROUND_SECTIONS,
  type CorrectionItem,
  type CorrectionPreview,
  type LocateBy,
  type RoundSection,
  type RoundView,
} from "@/lib/corrections/types";
import type { StoredReference } from "@/lib/generation/types";
import { DownloadMenu } from "./export-button";
import { HelpHint } from "./help/help-hint";
import { CameraIcon, CheckIcon, ChevronDownIcon, PlusIcon, XIcon } from "./icons";
import { OutputDocument } from "./output-document";
import { Button, buttonClass, cx, Input, Spinner, Textarea } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";
import { useDictation } from "./use-dictation";
import { VoiceInputButton } from "./voice-input-button";

const C = CORRECTIONS_COPY;
const TABS: LocateBy[] = ["page", "section", "text", "photo"];
/** Long edge of a photo sent for reading; keeps uploads small without losing handwriting. */
const PHOTO_EDGE = 2_000;
const POLL_RETRY_MS = 3_000;

export type SectionChoice = { id: string; label: string; part: number; locked: boolean };

type PhotoState = { status: "idle" | "reading" | "done" | "error"; message?: string; count?: number };

type Draft = {
  key: number;
  by: LocateBy;
  page: string;
  text: string;
  notes: string[];
  sectionIds: string[];
  change: string;
  photo: PhotoState;
};

type Phase = { name: "edit" } | { name: "preview"; preview: CorrectionPreview; chosen: string[] } | { name: "round"; round: RoundView };

const emptyDraft = (key: number, by: LocateBy): Draft => ({ key, by, page: "", text: "", notes: [], sectionIds: [], change: "", photo: { status: "idle" } });

function toItem(d: Draft): CorrectionItem {
  const base = { by: d.by, change: d.change.trim() };
  if (d.by === "page") return { ...base, page: Number(d.page) };
  if (d.by === "section") return { ...base, sectionIds: d.sectionIds };
  if (d.by === "photo") return { ...base, text: d.text, notes: d.notes };
  return { ...base, text: d.text };
}

function located(d: Draft): boolean {
  if (d.by === "page") return /^\d+$/.test(d.page.trim()) && Number(d.page) > 0;
  if (d.by === "section") return d.sectionIds.length > 0;
  if (d.by === "photo") return d.photo.status === "done" && (Boolean(d.text.trim()) || d.notes.length > 0);
  return d.text.trim().length > 0;
}

/** Shrinks a photo to `PHOTO_EDGE` and re-encodes it as JPEG (also turns HEIC and huge camera files into something small). */
async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

export function CorrectionsScreen({
  projectId,
  outputId,
  documentHref,
  sections,
  pages,
  staleMap,
  photos,
  initialRound,
  download,
  keepsVersions,
  references,
}: {
  projectId: string;
  outputId: string;
  documentHref: string;
  sections: SectionChoice[];
  /** Printed pages in the last PDF download's page map (0: none). */
  pages: number;
  staleMap: boolean;
  /** Whether the plan may read photos. */
  photos: boolean;
  initialRound: RoundView | null;
  download: { pdf: LockState; docx: LockState; projectStyle: CitationStyleId; lockedMessage?: string; docxUpgradeMessage?: string };
  keepsVersions: boolean;
  references: StoredReference[];
}) {
  const nextKey = useRef(1);
  const defaultTab: LocateBy = pages > 0 ? "page" : "section";
  const [drafts, setDrafts] = useState<Draft[]>(() => [emptyDraft(0, defaultTab)]);
  const [phase, setPhase] = useState<Phase>(initialRound ? { name: "round", round: initialRound } : { name: "edit" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { openUpgrade } = useUpgradePrompt();

  const update = (key: number, change: Partial<Draft>) => setDrafts((all) => all.map((d) => (d.key === key ? { ...d, ...change } : d)));

  async function check() {
    setError(null);
    if (drafts.some((d) => !d.change.trim() && !(d.by === "photo" && d.notes.length))) return setError(C.screen.needChange);
    if (drafts.some((d) => !located(d))) return setError(C.screen.needLocation);
    setBusy(true);
    try {
      const response = await fetch(`/api/projects/${projectId}/outputs/${outputId}/corrections`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ step: "preview", items: drafts.map(toItem) }),
      });
      const data = (await response.json().catch(() => null)) as { ok: boolean; preview?: CorrectionPreview; message?: string } | null;
      if (!data?.ok || !data.preview) return setError(data?.message ?? C.errors.failed);
      setPhase({ name: "preview", preview: data.preview, chosen: data.preview.sections.slice(0, MAX_ROUND_SECTIONS).map((s) => s.id) });
    } catch {
      setError(C.errors.failed);
    } finally {
      setBusy(false);
    }
  }

  async function start(chosen: string[]) {
    setError(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/projects/${projectId}/outputs/${outputId}/corrections`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ step: "start", items: drafts.map(toItem), sectionIds: chosen }),
      });
      const data = (await response.json().catch(() => null)) as { ok: boolean; roundId?: string; message?: string; reason?: ReasonCode } | null;
      if (!data?.ok || !data.roundId) {
        if (data?.reason) openUpgrade({ reason: data.reason, message: data.message });
        return setError(data?.message ?? C.errors.failed);
      }
      const labels = phase.name === "preview" ? new Map(phase.preview.sections.map((s) => [s.id, s])) : new Map();
      setPhase({
        name: "round",
        round: {
          id: data.roundId,
          status: "running",
          coins: 0,
          createdAt: new Date().toISOString(),
          sections: chosen.map((id) => ({ id, label: labels.get(id)?.label ?? id, title: "", items: labels.get(id)?.items ?? [], status: "queued", coins: 0 })),
        },
      });
    } catch {
      setError(C.errors.failed);
    } finally {
      setBusy(false);
    }
  }

  function again() {
    setDrafts([emptyDraft(nextKey.current++, defaultTab)]);
    setPhase({ name: "edit" });
    setError(null);
  }

  if (phase.name === "round") {
    return (
      <RoundPanel
        initial={phase.round}
        documentHref={documentHref}
        projectId={projectId}
        outputId={outputId}
        download={download}
        references={references}
        onAgain={again}
      />
    );
  }

  if (phase.name === "preview") {
    return (
      <PreviewPanel
        preview={phase.preview}
        chosen={phase.chosen}
        onChosen={(chosen) => setPhase({ ...phase, chosen })}
        busy={busy}
        error={error}
        keepsVersions={keepsVersions}
        onBack={() => {
          setError(null);
          setPhase({ name: "edit" });
        }}
        onConfirm={() => start(phase.chosen)}
        onUpgrade={(reason, message) => openUpgrade({ reason: reason as ReasonCode, message })}
      />
    );
  }

  return (
    <div className="mt-5 space-y-4">
      <header className="rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <h1 className="flex items-center gap-2 text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {C.screen.title}
          <HelpHint slug="make-corrections" />
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{C.screen.intro}</p>
      </header>

      {drafts.map((draft, i) => (
        <ItemCard
          key={draft.key}
          n={i + 1}
          draft={draft}
          sections={sections}
          pages={pages}
          staleMap={staleMap}
          photos={photos}
          disabled={busy}
          canRemove={drafts.length > 1}
          onChange={(change) => update(draft.key, change)}
          onRemove={() => setDrafts((all) => all.filter((d) => d.key !== draft.key))}
          onUpgrade={() => openUpgrade({ reason: "NEED_UPGRADE", message: C.screen.photo.locked })}
        />
      ))}

      {drafts.length < MAX_CORRECTION_ITEMS && (
        <button
          type="button"
          onClick={() => setDrafts((all) => [...all, emptyDraft(nextKey.current++, defaultTab)])}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong px-4 py-3.5 text-sm font-semibold text-muted transition-colors hover:border-accent hover:text-accent disabled:opacity-60"
        >
          <PlusIcon className="size-4" />
          {C.screen.add}
        </button>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-danger-bg px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="button" onClick={check} disabled={busy} className="h-12 w-full">
        {busy ? (
          <>
            <Spinner className="size-4" />
            {C.screen.checking}
          </>
        ) : (
          C.screen.check
        )}
      </Button>
    </div>
  );
}

function ItemCard({
  n,
  draft,
  sections,
  pages,
  staleMap,
  photos,
  disabled,
  canRemove,
  onChange,
  onRemove,
  onUpgrade,
}: {
  n: number;
  draft: Draft;
  sections: SectionChoice[];
  pages: number;
  staleMap: boolean;
  photos: boolean;
  disabled: boolean;
  canRemove: boolean;
  onChange: (change: Partial<Draft>) => void;
  onRemove: () => void;
  onUpgrade: () => void;
}) {
  const changeRef = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation({ value: draft.change, onChange: (change) => onChange({ change }), maxLength: MAX_CHANGE_LENGTH, inputRef: changeRef });
  const id = `correction-${draft.key}`;

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="text-sm font-semibold text-ink">
          {C.screen.item(n)}
        </h2>
        {canRemove && (
          <button type="button" onClick={onRemove} disabled={disabled} className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-danger">
            <XIcon className="size-3.5" />
            {C.screen.remove}
          </button>
        )}
      </div>

      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-faint">{C.screen.locateLabel}</p>
      <div role="tablist" aria-label={C.screen.locateLabel} className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={draft.by === tab}
            disabled={disabled}
            onClick={() => onChange({ by: tab })}
            className={cx(
              "rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors",
              draft.by === tab ? "bg-accent text-on-accent" : "bg-sunken text-muted hover:text-ink",
            )}
          >
            {C.screen.tabs[tab]}
          </button>
        ))}
      </div>

      <div className="mt-3">
        {draft.by === "page" && <PageField draft={draft} pages={pages} staleMap={staleMap} disabled={disabled} onChange={onChange} id={id} />}
        {draft.by === "section" && <SectionField draft={draft} sections={sections} disabled={disabled} onChange={onChange} />}
        {draft.by === "text" && (
          <label className="block">
            <span className="text-sm font-medium text-ink">{C.screen.text.label}</span>
            <span className="mt-0.5 block text-xs text-muted">{C.screen.text.hint}</span>
            <Textarea
              value={draft.text}
              onChange={(e) => onChange({ text: e.target.value })}
              maxLength={MAX_LOCATE_TEXT_LENGTH}
              rows={3}
              placeholder={C.screen.text.placeholder}
              disabled={disabled}
              className="mt-2 resize-y"
            />
          </label>
        )}
        {draft.by === "photo" && <PhotoField draft={draft} allowed={photos} disabled={disabled} onChange={onChange} onUpgrade={onUpgrade} />}
      </div>

      <label htmlFor={`${id}-change`} className="mt-4 block text-sm font-medium text-ink">
        {C.screen.change.label}
      </label>
      <div className="relative mt-2">
        <Textarea
          id={`${id}-change`}
          ref={changeRef}
          value={draft.change}
          onChange={(e) => onChange({ change: e.target.value })}
          readOnly={dictation.listening}
          maxLength={MAX_CHANGE_LENGTH}
          rows={3}
          placeholder={C.screen.change.placeholder}
          disabled={disabled}
          className="resize-y pb-11"
        />
        <div className="absolute bottom-2 right-2">
          <VoiceInputButton dictation={dictation} placement="above" disabled={disabled} />
        </div>
      </div>
    </section>
  );
}

function PageField({
  draft,
  pages,
  staleMap,
  disabled,
  onChange,
  id,
}: {
  draft: Draft;
  pages: number;
  staleMap: boolean;
  disabled: boolean;
  onChange: (change: Partial<Draft>) => void;
  id: string;
}) {
  if (!pages) return <p className="rounded-xl bg-sunken px-3.5 py-3 text-sm leading-relaxed text-muted">{C.screen.page.noMap}</p>;
  return (
    <div>
      <label htmlFor={`${id}-page`} className="text-sm font-medium text-ink">
        {C.screen.page.label}
      </label>
      <span className="mt-0.5 block text-xs text-muted">{C.screen.page.hint(pages)}</span>
      <Input
        id={`${id}-page`}
        inputMode="numeric"
        pattern="[0-9]*"
        value={draft.page}
        onChange={(e) => onChange({ page: e.target.value.replace(/\D/g, "").slice(0, 4) })}
        disabled={disabled}
        className="mt-2 w-28"
      />
      {staleMap && <p className="mt-2 text-xs leading-relaxed text-paywall">{C.screen.page.stale}</p>}
    </div>
  );
}

function SectionField({
  draft,
  sections,
  disabled,
  onChange,
}: {
  draft: Draft;
  sections: SectionChoice[];
  disabled: boolean;
  onChange: (change: Partial<Draft>) => void;
}) {
  const toggle = (sectionId: string) =>
    onChange({ sectionIds: draft.sectionIds.includes(sectionId) ? draft.sectionIds.filter((s) => s !== sectionId) : [...draft.sectionIds, sectionId] });
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">{C.screen.section.label}</legend>
      <span className="mt-0.5 block text-xs text-muted">{C.screen.section.hint}</span>
      <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto rounded-xl border border-line p-1.5">
        {sections.map((s) => (
          <li key={s.id}>
            <label
              className={cx(
                "flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-sm",
                s.locked ? "text-faint" : "cursor-pointer text-ink hover:bg-sunken",
                s.id.includes(".") ? "pl-6" : "font-medium",
              )}
            >
              <input
                type="checkbox"
                checked={draft.sectionIds.includes(s.id)}
                onChange={() => toggle(s.id)}
                disabled={disabled || s.locked}
                className="mt-0.5 size-4 shrink-0 accent-accent"
              />
              <span className="min-w-0">
                {s.label}
                {s.locked && <span className="ml-1.5 text-xs">({C.screen.section.own})</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

function PhotoField({
  draft,
  allowed,
  disabled,
  onChange,
  onUpgrade,
}: {
  draft: Draft;
  allowed: boolean;
  disabled: boolean;
  onChange: (change: Partial<Draft>) => void;
  onUpgrade: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const P = C.screen.photo;

  if (!allowed) {
    return (
      <div className="rounded-xl bg-sunken px-3.5 py-3">
        <p className="text-sm leading-relaxed text-muted">{P.locked}</p>
        <button type="button" onClick={onUpgrade} className={buttonClass("secondary", "sm", "mt-2")}>
          {C.seePlans}
        </button>
      </div>
    );
  }

  async function read(files: FileList | null) {
    if (!files?.length) return;
    if (files.length > MAX_PHOTOS_PER_READ) return onChange({ photo: { status: "error", message: P.tooMany(MAX_PHOTOS_PER_READ) } });
    onChange({ photo: { status: "reading", count: files.length } });
    try {
      const form = new FormData();
      for (const file of Array.from(files)) form.append("photo", await shrinkPhoto(file), "page.jpg");
      const response = await fetch("/api/corrections/photos", { method: "POST", body: form });
      const data = (await response.json().catch(() => null)) as
        | { ok: true; photos: ({ ok: true; reading: { printed: string; notes: string[] } } | { ok: false; message: string })[] }
        | { ok: false; message: string }
        | null;
      if (!data?.ok) return onChange({ photo: { status: "error", message: data?.message ?? P.unreadable } });
      const read = data.photos.filter((p): p is { ok: true; reading: { printed: string; notes: string[] } } => p.ok);
      if (!read.length) return onChange({ photo: { status: "error", message: data.photos.find((p) => !p.ok)?.message ?? P.unreadable } });
      onChange({
        text: read.map((p) => p.reading.printed).filter(Boolean).join("\n\n"),
        notes: read.flatMap((p) => p.reading.notes),
        photo: { status: "done", count: read.length, message: read.length < data.photos.length ? P.unreadable : undefined },
      });
    } catch {
      onChange({ photo: { status: "error", message: P.unreadable } });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div>
      <span className="text-sm font-medium text-ink">{P.label}</span>
      <span className="mt-0.5 block text-xs text-muted">{P.hint}</span>
      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => read(e.target.files)} />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || draft.photo.status === "reading"}
        className={buttonClass("secondary", "md", "mt-2 gap-2")}
      >
        {draft.photo.status === "reading" ? <Spinner className="size-4" /> : <CameraIcon className="size-4" />}
        {draft.photo.status === "reading" ? P.reading : P.choose}
      </button>
      {draft.photo.status === "error" && draft.photo.message && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {draft.photo.message}
        </p>
      )}
      {draft.photo.status === "done" && (
        <div className="mt-3 space-y-3 rounded-xl border border-line p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-faint">{P.read}</p>
          {draft.photo.message && <p className="text-xs text-paywall">{draft.photo.message}</p>}
          <label className="block">
            <span className="text-xs font-medium text-muted">{P.printed}</span>
            <Textarea
              value={draft.text}
              onChange={(e) => onChange({ text: e.target.value })}
              maxLength={MAX_LOCATE_TEXT_LENGTH}
              rows={3}
              disabled={disabled}
              className="mt-1 resize-y text-sm"
            />
          </label>
          <div>
            <span className="text-xs font-medium text-muted">{P.notes}</span>
            {draft.notes.length ? (
              <ul className="mt-1 space-y-1">
                {draft.notes.map((note, i) => (
                  <li key={i} className="flex items-start justify-between gap-2 rounded-lg bg-sunken px-2.5 py-1.5 text-sm text-ink">
                    <span className="min-w-0 break-words">{note}</span>
                    <button
                      type="button"
                      aria-label={C.screen.remove}
                      onClick={() => onChange({ notes: draft.notes.filter((_, j) => j !== i) })}
                      disabled={disabled}
                      className="shrink-0 text-faint hover:text-danger"
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">{P.noNotes}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PreviewPanel({
  preview,
  chosen,
  onChosen,
  busy,
  error,
  keepsVersions,
  onBack,
  onConfirm,
  onUpgrade,
}: {
  preview: CorrectionPreview;
  chosen: string[];
  onChosen: (chosen: string[]) => void;
  busy: boolean;
  error: string | null;
  keepsVersions: boolean;
  onBack: () => void;
  onConfirm: () => void;
  onUpgrade: (reason: string, message: string) => void;
}) {
  const P = C.preview;
  const total = chosen.length * preview.coinsEach;
  const tooMany = chosen.length > MAX_ROUND_SECTIONS;
  const toggle = (id: string) => onChosen(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);

  return (
    <div className="mt-5 space-y-4">
      <header className="rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{P.title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{P.intro}</p>
      </header>

      {preview.staleMap && <p className="rounded-xl bg-paywall-bg px-4 py-2.5 text-sm text-paywall">{C.screen.page.stale}</p>}

      {preview.sections.length > 0 && (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-soft">
          {preview.sections.map((s) => (
            <li key={s.id}>
              <label className="flex cursor-pointer items-start gap-3 px-4 py-3.5">
                <input
                  type="checkbox"
                  checked={chosen.includes(s.id)}
                  onChange={() => toggle(s.id)}
                  disabled={busy}
                  className="mt-0.5 size-4 shrink-0 accent-accent"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{s.label}</span>
                  <span className="block text-xs text-faint">{P.forItems(s.items.map((i) => i + 1).join(", "))}</span>
                </span>
                <span className="shrink-0 text-sm tabular-nums text-muted">{P.coins(preview.coinsEach)}</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {preview.unplaced.length > 0 && (
        <div className="rounded-2xl border border-paywall/30 bg-paywall-bg p-4">
          <p className="text-sm font-semibold text-paywall">{P.unplaced}</p>
          <ul className="mt-2 space-y-1.5">
            {preview.unplaced.map((u) => (
              <li key={u.item} className="text-sm leading-relaxed text-ink">
                <span className="font-semibold">{C.screen.item(u.item + 1)}:</span> {P.reasons[u.reason]}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-line bg-surface p-4 shadow-soft">
        <p className="text-sm font-semibold text-ink">{P.total(chosen.length, total)}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">{keepsVersions ? P.versionNote : P.noVersionNote}</p>
        {tooMany && <p className="mt-2 text-sm text-danger">{P.tooMany(MAX_ROUND_SECTIONS)}</p>}
        {preview.blocked && (
          <div className="mt-3 rounded-xl bg-sunken px-3.5 py-3">
            <p className="text-sm text-ink">{preview.blocked.message}</p>
            <button type="button" onClick={() => onUpgrade(preview.blocked!.reason, preview.blocked!.message)} className={buttonClass("secondary", "sm", "mt-2")}>
              {C.seePlans}
            </button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-danger-bg px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
        <Button type="button" variant="secondary" onClick={onBack} disabled={busy} className="h-12">
          {P.edit}
        </Button>
        <Button type="button" onClick={onConfirm} disabled={busy || !chosen.length || tooMany || Boolean(preview.blocked)} className="h-12">
          {busy ? (
            <>
              <Spinner className="size-4" />
              {P.starting}
            </>
          ) : (
            P.confirm
          )}
        </Button>
      </div>
    </div>
  );
}

function RoundPanel({
  initial,
  documentHref,
  projectId,
  outputId,
  download,
  references,
  onAgain,
}: {
  initial: RoundView;
  documentHref: string;
  projectId: string;
  outputId: string;
  download: { pdf: LockState; docx: LockState; projectStyle: CitationStyleId; lockedMessage?: string; docxUpgradeMessage?: string };
  references: StoredReference[];
  onAgain: () => void;
}) {
  const [round, setRound] = useState(initial);
  const [stalled, setStalled] = useState(false);
  const running = round.status === "running";

  useEffect(() => {
    if (!running) return;
    let stopped = false;
    let failures = 0;
    (async () => {
      while (!stopped) {
        try {
          const response = await fetch(`/api/corrections/${encodeURIComponent(round.id)}`, { method: "POST", cache: "no-store" });
          const data = (await response.json().catch(() => null)) as { ok: boolean; round?: RoundView } | null;
          if (stopped) return;
          if (data?.ok && data.round) {
            failures = 0;
            setStalled(false);
            setRound(data.round);
            if (data.round.status !== "running") return;
            continue;
          }
        } catch {
          // Network trouble: retried below.
        }
        failures++;
        if (failures >= 3) setStalled(true);
        await new Promise((resolve) => setTimeout(resolve, POLL_RETRY_MS));
      }
    })();
    return () => {
      stopped = true;
    };
  }, [round.id, running]);

  const R = C.result;
  return (
    <div className="mt-5 space-y-4">
      <header className="rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{running ? C.progress.title : R.title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{running ? C.progress.intro : R[round.status as "complete" | "partial" | "failed"]}</p>
        {!running && round.coins > 0 && <p className="mt-1 text-xs text-faint">{R.coins(round.coins)}</p>}
        {stalled && running && <p className="mt-2 text-xs text-paywall">{C.progress.stalled}</p>}
        {!running && (
          <div className="mt-5 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
            <Link href={documentHref} className={buttonClass("secondary", "lg", "w-full")}>
              {R.open}
            </Link>
            <DownloadMenu outputId={outputId} projectId={projectId} {...download} buttonClassName={buttonClass("primary", "lg", "w-full")} />
          </div>
        )}
      </header>

      <ul className="space-y-3">
        {round.sections.map((s) => (
          <SectionRow key={s.id} section={s} references={references} />
        ))}
      </ul>

      {!running && (
        <button type="button" onClick={onAgain} className="text-sm font-semibold text-accent hover:underline">
          {R.again}
        </button>
      )}
    </div>
  );
}

function SectionRow({ section, references }: { section: RoundSection; references: StoredReference[] }) {
  const [open, setOpen] = useState(false);
  const S = C.progress.status;
  const tone = { queued: "text-faint", writing: "text-accent", done: "text-oa", failed: "text-paywall" }[section.status];
  const canShow = section.status === "done" && section.before != null && section.after != null;
  return (
    <li className="rounded-2xl border border-line bg-surface shadow-soft">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">{section.label}</span>
          {section.status === "failed" && section.error && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{section.error}</span>}
        </span>
        <span className={cx("inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold", tone)}>
          {section.status === "writing" && <Spinner className="size-3.5" />}
          {section.status === "done" && <CheckIcon className="size-3.5" strokeWidth={2.4} />}
          {S[section.status]}
        </span>
      </div>
      {canShow && (
        <>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="flex w-full items-center gap-1.5 border-t border-line px-4 py-2.5 text-xs font-semibold text-accent"
          >
            <ChevronDownIcon className={cx("size-3.5 transition-transform", open && "rotate-180")} />
            {open ? C.result.hide : C.result.show}
          </button>
          {open && (
            <div className="grid gap-4 border-t border-line px-4 py-4 lg:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-faint">{C.result.before}</p>
                <div className="mt-2 rounded-xl bg-sunken p-3 text-sm opacity-80">
                  <OutputDocument markdown={section.before!} references={references} />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-oa">{C.result.after}</p>
                <div className="mt-2 rounded-xl border border-oa/30 p-3 text-sm">
                  <OutputDocument markdown={section.after!} references={references} />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </li>
  );
}
