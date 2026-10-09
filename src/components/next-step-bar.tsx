"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type DragEvent,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { startGenerationAction } from "@/lib/actions/generations";
import { PLANS_HREF } from "@/lib/billing/links";
import { isDocumentUsed, isPlanLocked, opensUpgradeScreen, type LockState } from "@/lib/billing/locks";
import { WALLET_EVENT, type ActionPrice, type NextStepPricing, type ReasonCode } from "@/lib/billing/types";
import type { Brief } from "@/lib/brief/schema";
import type { FullDocumentOffer } from "@/lib/full-document/types";
import { NEXT_STEP_COPY, OUTPUT_COPY, type NextStepId } from "@/lib/copy";
import { COINS_COPY, suggestsUpgrade } from "@/lib/copy/coins";
import { ERROR_COPY } from "@/lib/copy/loading";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import {
  hasEnoughSources,
  MAX_INSTRUCTIONS_LENGTH,
  MAX_QUESTION_LENGTH,
  MIN_SOURCES,
  SUMMARY_FORMATS,
  type OutputKind,
  type SummaryFormat,
} from "@/lib/generation/types";
import { AddMaterialsDialog } from "./add-materials-dialog";
import { AlertIcon, ArrowRightIcon, ChevronDownIcon, FileTextIcon, LockIcon, PlusIcon, XIcon } from "./icons";
import { Loader } from "./loader";
import { closesOnKey } from "./panel-dismiss";
import { ProjectBrief, type BriefFlush } from "./project-brief";
import { FiguresPanel, type FiguresConfig } from "./figures-panel";
import { ResultsPanel, type ResultsConfig } from "./results-panel";
import { ProjectFiles, type FilesConfig, type ProjectUploads } from "./project-files";
import { cx } from "./ui";
import { useDictation } from "./use-dictation";
import { useUpgradePrompt } from "./upgrade-prompt";
import { UploadEntry } from "./upload-entry";
import { VoiceInputButton } from "./voice-input-button";

type Reply = { text: string; tone: "info" | "error"; upgrade?: boolean };

/** Sections of the optional area inside the panel. */
export type PanelSection = "instructions" | "details" | "files" | "results";
export type PanelState = { open: boolean; focus: PanelSection | null };

/** Server data for the optional area: the project brief and the plan's uploads. */
export type ProjectPanelData = {
  brief: { initial: Brief | null; raw: string | null; price: ActionPrice; analysisAvailable: boolean };
  uploads: { state: LockState; config: FilesConfig | null };
  /** Uploaded images placed in the documents (with uploads, on Student and Pro). */
  figures?: FiguresConfig | null;
  /** Data files analysed with statistical tests (with uploads, on Student and Pro). */
  results?: ResultsConfig | null;
  /** "Full project" (or dissertation, thesis…) when the work type offers it. */
  fullDocument?: FullDocumentOffer | null;
};

const SECTION_ID: Record<PanelSection, string> = {
  instructions: "next-step-instructions",
  details: "next-step-details",
  files: "next-step-files",
  results: "next-step-results",
};

const D = NEXT_STEP_COPY.dataCards;

/** Cards in the order of the picture: the quickest first, the full document last. */
const CARD_ORDER: NextStepId[] = ["summary", "background", "lit-review"];

const WIDE_QUERY = "(min-width: 40rem)";

function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True from the `sm` breakpoint up; the panel is inline there and a bottom sheet below it. */
function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE_QUERY).matches, () => true);
}

function priceFor(pricing: NextStepPricing, kind: OutputKind, format: SummaryFormat): ActionPrice {
  if (kind === "summary") return pricing.summary[format];
  return pricing[kind];
}

/**
 * "Step 2": what to create from the selected papers and ready files. Option cards show their cost and
 * requirement; a question box answers from the same sources; "Add materials" and a closable
 * "Optional instructions" area (instructions, project details, files) sit underneath. On phones the
 * panel opens as a bottom sheet from a sticky button.
 */
export function NextStepBar({
  projectId,
  count,
  pricing,
  data,
  uploads,
  panel,
  onPanelChange,
}: {
  projectId: string;
  /** Selected papers. */
  count: number;
  pricing: NextStepPricing;
  data: ProjectPanelData;
  /** The project's uploads (ready files count as sources together with the selected papers). */
  uploads: ProjectUploads;
  panel: PanelState;
  onPanelChange: (next: PanelState) => void;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<NextStepId | null>(null);
  const [format, setFormat] = useState<SummaryFormat>("basic");
  const [reply, setReply] = useState<Reply | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<NextStepId | "qa" | "discuss" | null>(null);
  const [instructions, setInstructions] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [savedBrief, setSavedBrief] = useState<Brief | null>(data.brief.initial);
  const flushBrief = useRef<BriefFlush | null>(null);
  const [, startTransition] = useTransition();
  const { openUpgrade } = useUpgradePrompt();
  const inputRef = useRef<HTMLInputElement>(null);
  const dictation = useDictation({ value: text, onChange: setText, maxLength: MAX_QUESTION_LENGTH * 2, inputRef });
  const wide = useWide();
  const readyFiles = uploads.files.filter((f) => f.status === "ready").length;
  const sources = count + readyFiles;
  const hasSources = sources > 0;

  const openPanel = useCallback((focus: PanelSection | null = null) => onPanelChange({ open: true, focus }), [onPanelChange]);
  const closePanel = useCallback(() => onPanelChange({ open: false, focus: null }), [onPanelChange]);

  // Esc closes the optional area (the bottom sheet handles its own Esc first).
  useEffect(() => {
    if (!panel.open || sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && closesOnKey(true, event.key)) closePanel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [panel.open, sheetOpen, closePanel]);

  /** Explains a blocked option; plan locks and empty coins also open the upgrade screen. */
  function explainBlocked(reason: ReasonCode, message: string) {
    const documentUsed = reason === "DOC_LOCKED";
    setReply({ text: documentUsed ? UPGRADE_COPY.documentUsed : message, tone: "info", upgrade: suggestsUpgrade(reason) });
    if (opensUpgradeScreen(reason)) openUpgrade({ reason });
  }

  function start(kind: OutputKind, id: NextStepId | "qa" | "discuss", options: { format?: SummaryFormat; question?: string; analysisRunId?: string } = {}) {
    if (busy) return;
    if (!hasEnoughSources(kind, count, readyFiles)) {
      const label = kind === "qa" ? NEXT_STEP_COPY.askTask : OUTPUT_COPY.titles[kind];
      setReply({ text: NEXT_STEP_COPY.tooFew(MIN_SOURCES[kind], sources, label), tone: "info" });
      return;
    }
    const blocked = priceFor(pricing, kind, options.format ?? format).blocked;
    if (blocked) {
      explainBlocked(blocked.reason, blocked.message);
      return;
    }
    const extra = kind === "lit-review" || kind === "background" ? instructions.trim() : "";
    if (extra.length > MAX_INSTRUCTIONS_LENGTH) {
      setReply({ text: NEXT_STEP_COPY.instructionsTooLong(MAX_INSTRUCTIONS_LENGTH), tone: "info" });
      return;
    }
    setBusy(id);
    setReply(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof startGenerationAction>>;
      try {
        await flushBrief.current?.();
        result = await startGenerationAction(projectId, kind, extra ? { ...options, instructions: extra } : options);
      } catch (error) {
        console.error(error);
        setBusy(null);
        setReply({ text: ERROR_COPY.action, tone: "error" });
        return;
      }
      if (result.ok) {
        router.push(`/projects/${projectId}/outputs/${result.outputId}`);
        return;
      }
      setBusy(null);
      if (result.wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: result.wallet }));
      if (result.reason) {
        explainBlocked(result.reason, result.message);
        router.refresh();
      } else {
        setReply({ text: result.message, tone: "error" });
      }
    });
  }

  function isBlocked(id: NextStepId): boolean {
    if (id === "summary") return SUMMARY_FORMATS.every((f) => pricing.summary[f].blocked);
    return Boolean(pricing[id].blocked);
  }

  function pick(id: NextStepId) {
    if (id === "summary") {
      const blocked = isBlocked("summary") ? pricing.summary.basic.blocked : null;
      if (blocked) explainBlocked(blocked.reason, blocked.message);
      else setReply(null);
      setSelected((v) => (v === "summary" || blocked ? null : "summary"));
      return;
    }
    setSelected(id);
    start(id, id);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    dictation.accept();
    const question = text.trim();
    if (!question) {
      setReply({ text: hasSources ? NEXT_STEP_COPY.questionEmpty : NEXT_STEP_COPY.selectFirst, tone: "info" });
      return;
    }
    if (question.length > MAX_QUESTION_LENGTH) {
      setReply({ text: NEXT_STEP_COPY.questionTooLong(MAX_QUESTION_LENGTH), tone: "info" });
      return;
    }
    start("qa", "qa", { question });
  }

  /** Opens the Results data panel; plans without uploads or results analysis see the upgrade screen. */
  function analyse() {
    if (!uploads.enabled || !data.results) {
      openUpgrade({ reason: "NEED_UPGRADE" });
      return;
    }
    setReply(null);
    openPanel("results");
  }

  /** Discusses the latest computed results against the selected papers. */
  function discuss() {
    if (!uploads.enabled || !data.results) {
      openUpgrade({ reason: "NEED_UPGRADE" });
      return;
    }
    const latest = data.results.recent[0];
    if (!latest) {
      setReply({ text: D.needsRun, tone: "info" });
      openPanel("results");
      return;
    }
    if (count < MIN_SOURCES.discussion) {
      setReply({ text: D.tooFewPapers, tone: "info" });
      return;
    }
    start("discussion", "discuss", { analysisRunId: latest.id });
  }

  /** Plans without uploads see the upgrade screen; others get the add-materials dialog. */
  function addMaterials() {
    if (!uploads.enabled) {
      openUpgrade({ reason: "NEED_UPGRADE" });
      return;
    }
    setDialogOpen(true);
  }

  function addChosen(files: File[]) {
    setDialogOpen(false);
    uploads.addFiles(files);
    openPanel("files");
  }

  function onDragOver(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDragging(true);
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    setDragging(false);
    if (!uploads.enabled) {
      openUpgrade({ reason: "NEED_UPGRADE" });
      return;
    }
    if (!uploads.configured) {
      setDialogOpen(true);
      return;
    }
    addChosen(Array.from(event.dataTransfer.files));
  }

  function cardMeta(id: NextStepId): string {
    const coins = id === "summary" ? NEXT_STEP_COPY.fromCoins(Math.min(...SUMMARY_FORMATS.map((f) => pricing.summary[f].coins))) : NEXT_STEP_COPY.coins(pricing[id].coins);
    return MIN_SOURCES[id] > 1 ? `${coins} · ${NEXT_STEP_COPY.needs(MIN_SOURCES[id])}` : coins;
  }

  const hasInstructions = instructions.trim().length > 0;
  const titleId = "step2-title";
  const dataLocked = !uploads.enabled || !data.results;
  const latestRun = data.results?.recent[0];
  const discussBlocked = Boolean(pricing.discussion.blocked);

  const body = (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={titleId} className="text-lg font-bold tracking-tight text-ink">
          {dragging ? UPLOADS_COPY.dropOnBar : NEXT_STEP_COPY.step2Title(sources)}
        </h2>
        <p className="text-xs font-medium text-muted">{NEXT_STEP_COPY.costNote}</p>
      </div>
      {!hasSources && <p className="mt-1 text-sm text-muted">{NEXT_STEP_COPY.step2Empty}</p>}

      {reply && (
        <div
          role={reply.tone === "error" ? "alert" : "status"}
          className={cx(
            "animate-fade-up mt-3 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm",
            reply.tone === "error" ? "border-danger/30 bg-danger-bg text-danger" : "border-accent/30 bg-accent-soft text-ink",
          )}
        >
          {reply.tone === "error" ? <AlertIcon className="mt-0.5 size-4 shrink-0 text-danger" /> : <FileTextIcon className="mt-0.5 size-4 shrink-0 text-accent" />}
          <p className="flex-1 leading-relaxed">
            {reply.text}
            {reply.upgrade && (
              <>
                {" "}
                <Link href={PLANS_HREF} className="font-semibold text-accent-ink underline-offset-2 hover:underline">
                  {COINS_COPY.upgradeLink}
                </Link>
              </>
            )}
          </p>
          <button
            type="button"
            onClick={() => setReply(null)}
            className="grid size-6 shrink-0 place-items-center rounded-md text-faint hover:bg-sunken hover:text-ink"
            aria-label={NEXT_STEP_COPY.dismiss}
            title={NEXT_STEP_COPY.dismiss}
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {CARD_ORDER.map((id) => {
          const blocked = isBlocked(id);
          const price = id === "lit-review" || id === "background" ? pricing[id] : undefined;
          const locked = isPlanLocked(price);
          const used = isDocumentUsed(price);
          const short = !hasEnoughSources(id, count, readyFiles);
          const note = used ? UPGRADE_COPY.documentUsed : locked ? NEXT_STEP_COPY.locked : blocked ? COINS_COPY.reasonShort : null;
          return (
            <OptionCard
              key={id}
              title={NEXT_STEP_COPY.cards[id]}
              meta={cardMeta(id)}
              note={note}
              short={short}
              active={selected === id && !blocked}
              locked={locked}
              blocked={blocked}
              busy={busy === id}
              disabled={busy !== null}
              expanded={id === "summary" ? selected === "summary" : undefined}
              onClick={() => pick(id)}
            />
          );
        })}
        {data.fullDocument && (
          <FullDocumentCard
            offer={data.fullDocument}
            short={data.fullDocument.minSources != null && sources < data.fullDocument.minSources}
            disabled={busy !== null}
            onUpgrade={() => openUpgrade({ reason: "NEED_UPGRADE", message: data.fullDocument?.upgradeMessage })}
          />
        )}
        <OptionCard
          title={D.analyse}
          meta={D.analyseMeta(pricing.results.coins)}
          note={dataLocked ? NEXT_STEP_COPY.locked : null}
          short={false}
          active={false}
          locked={dataLocked}
          blocked={dataLocked}
          busy={false}
          disabled={busy !== null}
          onClick={analyse}
        />
        <OptionCard
          title={D.discuss}
          meta={`${NEXT_STEP_COPY.coins(pricing.discussion.coins)} · ${D.needsPaper}`}
          note={dataLocked ? NEXT_STEP_COPY.locked : discussBlocked ? COINS_COPY.reasonShort : latestRun ? D.latestRun(latestRun.datasetName) : D.needsData}
          short={!dataLocked && (count < MIN_SOURCES.discussion || !latestRun)}
          active={false}
          locked={dataLocked}
          blocked={dataLocked || discussBlocked}
          busy={busy === "discuss"}
          disabled={busy !== null}
          onClick={discuss}
        />
      </div>

      {selected === "summary" && (
        <div className="animate-fade-up mt-3 rounded-2xl border border-line bg-canvas/60 p-3">
          <p className="px-1 text-sm font-semibold text-ink" id="summary-format-label">
            {NEXT_STEP_COPY.formatTitle}
          </p>
          <div role="radiogroup" aria-labelledby="summary-format-label" className="mt-2 grid gap-2 sm:grid-cols-3">
            {SUMMARY_FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={format === f}
                onClick={() => setFormat(f)}
                className={cx(
                  "rounded-xl border-2 px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  format === f ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-line-strong",
                )}
              >
                <span className={cx("flex items-baseline justify-between gap-2 text-sm font-semibold", format === f ? "text-accent-ink" : "text-ink")}>
                  {NEXT_STEP_COPY.formats[f].label}
                  <span className="text-xs font-medium text-muted">{NEXT_STEP_COPY.coins(pricing.summary[f].coins)}</span>
                </span>
                <span className="mt-0.5 block text-xs leading-snug text-muted">{NEXT_STEP_COPY.formats[f].hint}</span>
                {pricing.summary[f].blocked && <span className="mt-1 block text-xs font-medium text-faint">{COINS_COPY.reasonShort}</span>}
              </button>
            ))}
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => start("summary", "summary", { format })}
              disabled={busy !== null}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent shadow-sm transition hover:bg-accent-hover active:scale-[0.98] disabled:opacity-60 motion-reduce:active:scale-100"
            >
              {busy === "summary" ? <Loader label={NEXT_STEP_COPY.starting} showLabel /> : NEXT_STEP_COPY.summarise}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={submit} className="mt-5">
        <label htmlFor="next-step-question" className="block text-sm font-semibold text-ink">
          {NEXT_STEP_COPY.askTitle}
        </label>
        <div className="mt-2 flex items-center gap-1.5 rounded-2xl border border-line bg-canvas/60 py-1.5 pl-3 pr-1.5 transition focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10">
          <input
            id="next-step-question"
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={hasSources ? NEXT_STEP_COPY.inputPlaceholder : NEXT_STEP_COPY.inputPlaceholderEmpty}
            aria-describedby="next-step-hint"
            maxLength={MAX_QUESTION_LENGTH * 2}
            disabled={busy !== null}
            readOnly={dictation.listening}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none disabled:opacity-60"
          />
          <VoiceInputButton dictation={dictation} placement="above" disabled={busy !== null} />
          <button
            type="submit"
            aria-label={NEXT_STEP_COPY.send}
            title={NEXT_STEP_COPY.send}
            disabled={busy !== null}
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-on-accent transition hover:bg-accent-hover active:scale-95 disabled:opacity-60 motion-reduce:active:scale-100"
          >
            {busy === "qa" ? <Loader label={NEXT_STEP_COPY.starting} /> : <ArrowRightIcon className="size-4" strokeWidth={2.2} />}
          </button>
        </div>
        <p id="next-step-hint" className="mt-1 text-xs text-faint">
          {NEXT_STEP_COPY.questionHint}
        </p>
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <button
          type="button"
          onClick={addMaterials}
          disabled={busy !== null}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink transition hover:border-accent/50 hover:bg-accent-soft hover:text-accent-ink disabled:opacity-60"
        >
          {uploads.enabled ? <PlusIcon className="size-4" strokeWidth={2.2} /> : <LockIcon className="size-4" />}
          {NEXT_STEP_COPY.addMaterials}
        </button>
        <button
          type="button"
          onClick={() => (panel.open ? closePanel() : openPanel())}
          aria-expanded={panel.open}
          aria-controls="next-step-options"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink transition hover:border-accent/50 hover:bg-accent-soft hover:text-accent-ink"
        >
          {panel.open ? NEXT_STEP_COPY.instructionsHide : NEXT_STEP_COPY.instructionsToggle}
          <ChevronDownIcon className={cx("size-4 transition-transform motion-reduce:transition-none", panel.open && "rotate-180")} />
        </button>
        {!panel.open && hasInstructions && <span className="text-xs text-oa">{NEXT_STEP_COPY.instructionsAdded}</span>}
      </div>

      <div
        id="next-step-options"
        role="region"
        aria-labelledby="next-step-options-title"
        hidden={!panel.open}
        className="animate-fade-up mt-3 rounded-2xl border border-line bg-canvas/60 p-3 sm:p-4"
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 id="next-step-options-title" className="text-sm font-semibold text-ink">
            {NEXT_STEP_COPY.instructionsToggle}
          </h3>
          <CloseButton onClick={closePanel} />
        </div>
        <PanelScroller open={panel.open} focus={panel.focus} />
        <OptionsPanel
          projectId={projectId}
          plan={pricing.plan}
          data={data}
          brief={savedBrief}
          flushRef={flushBrief}
          uploads={uploads}
          instructions={instructions}
          onInstructions={setInstructions}
          disabled={busy !== null}
          onBriefSaved={setSavedBrief}
        />
      </div>
    </>
  );

  const dialog = uploads.enabled && (
    <AddMaterialsDialog open={dialogOpen} config={uploads.config} configured={uploads.configured} onClose={() => setDialogOpen(false)} onFiles={addChosen} />
  );

  if (!wide) {
    return (
      <>
        <div className="sticky bottom-3 z-20 mt-6">
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            className="flex w-full items-center justify-between gap-3 rounded-2xl bg-accent px-4 py-3.5 text-left text-on-accent shadow-pop transition active:scale-[0.99] motion-reduce:active:scale-100"
          >
            <span className="min-w-0">
              <span className="block text-sm font-bold">{NEXT_STEP_COPY.openSheet}</span>
              <span className="block truncate text-xs text-on-accent/80">{NEXT_STEP_COPY.step2Title(sources)}</span>
            </span>
            <ChevronDownIcon className="size-5 shrink-0 rotate-180" />
          </button>
        </div>
        <Step2Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} labelledBy={titleId}>
          {body}
        </Step2Sheet>
        {dialog}
      </>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
      className={cx(
        "animate-fade-up mt-8 rounded-3xl border bg-surface p-4 shadow-soft transition-colors motion-reduce:transition-none sm:p-6",
        dragging ? "border-accent ring-4 ring-accent/15" : "border-line",
      )}
    >
      {body}
      {dialog}
    </section>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-ink"
      aria-label={NEXT_STEP_COPY.instructionsClose}
      title={NEXT_STEP_COPY.instructionsClose}
    >
      <XIcon className="size-4" />
    </button>
  );
}

const cardClass = (state: { active: boolean; muted: boolean }) =>
  cx(
    "group flex min-h-[5.5rem] w-full flex-col justify-between rounded-2xl border-2 p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.99] motion-reduce:active:scale-100",
    state.active
      ? "border-accent bg-accent-soft"
      : state.muted
        ? "border-dashed border-line bg-surface hover:border-line-strong"
        : "border-line bg-surface hover:border-accent/60 hover:bg-accent-soft/40 hover:shadow-soft",
  );

function OptionCard({
  title,
  meta,
  note,
  short,
  active,
  blocked,
  locked,
  busy,
  disabled,
  expanded,
  onClick,
}: {
  title: string;
  meta: string;
  note: string | null;
  /** Not enough sources yet: the requirement is highlighted and choosing the card explains it. */
  short: boolean;
  active: boolean;
  blocked: boolean;
  locked: boolean;
  busy: boolean;
  disabled: boolean;
  expanded?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={expanded === undefined ? active : undefined}
      aria-expanded={expanded}
      aria-disabled={blocked || undefined}
      disabled={disabled}
      className={cx(cardClass({ active, muted: blocked || short }), "disabled:cursor-not-allowed disabled:opacity-60")}
    >
      <span className="flex items-start justify-between gap-2">
        <span className={cx("text-sm font-semibold", active ? "text-accent-ink" : blocked ? "text-muted" : "text-ink")}>{title}</span>
        {busy ? (
          <Loader label={NEXT_STEP_COPY.starting} className="text-accent" />
        ) : locked ? (
          <LockIcon className="size-4 shrink-0 text-faint" />
        ) : (
          <ArrowRightIcon className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
        )}
      </span>
      <span className="mt-3 block">
        <span className={cx("block text-xs", short ? "font-medium text-paywall" : "text-muted")}>{meta}</span>
        {note && <span className="mt-0.5 block text-xs font-medium text-faint">{note}</span>}
      </span>
    </button>
  );
}

/** The full document: opens the setup page, or the upgrade screen when the plan does not include it. */
function FullDocumentCard({ offer, short, disabled, onUpgrade }: { offer: FullDocumentOffer; short: boolean; disabled: boolean; onUpgrade: () => void }) {
  const className = cx(cardClass({ active: false, muted: offer.upgrade || short }), disabled && "pointer-events-none opacity-60");
  const requirement = offer.minSources && offer.minSources > 1 && !offer.upgrade ? ` · ${NEXT_STEP_COPY.needs(offer.minSources)}` : "";
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className={cx("text-sm font-semibold", offer.upgrade ? "text-muted" : "text-ink")}>{offer.title ?? offer.label}</span>
        {offer.upgrade ? (
          <LockIcon className="size-4 shrink-0 text-faint" />
        ) : (
          <ArrowRightIcon className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
        )}
      </span>
      <span className={cx("mt-3 block text-xs", short && !offer.upgrade ? "font-medium text-paywall" : "text-muted")}>
        {offer.note}
        {requirement}
      </span>
    </>
  );
  if (offer.upgrade) {
    return (
      <button type="button" onClick={onUpgrade} disabled={disabled} className={className}>
        {body}
      </button>
    );
  }
  return (
    <Link href={offer.href} aria-disabled={disabled || undefined} className={className}>
      {body}
    </Link>
  );
}

/** Brings the requested section into view when the area opens (e.g. "Files" after adding materials). */
function PanelScroller({ open, focus }: { open: boolean; focus: PanelSection | null }) {
  useEffect(() => {
    if (!open || !focus) return;
    const id = window.setTimeout(() => {
      document.getElementById(SECTION_ID[focus])?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 50);
    return () => window.clearTimeout(id);
  }, [open, focus]);
  return null;
}

/** Bottom sheet holding the whole Step 2 panel on narrow screens (portal, so the sticky button does not clip it). */
function Step2Sheet({ open, onClose, labelledBy, children }: { open: boolean; onClose: () => void; labelledBy: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (closesOnKey(open, e.key)) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50" hidden={!open}>
      <div className="absolute inset-0 bg-overlay" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="animate-fade-up absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface p-4 pb-8 shadow-pop"
      >
        <div className="mb-2 flex justify-end">
          <CloseButton onClick={onClose} />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Per-request instructions, Project details and Files. */
function OptionsPanel({
  projectId,
  plan,
  data,
  brief,
  flushRef,
  uploads,
  instructions,
  onInstructions,
  disabled,
  onBriefSaved,
}: {
  projectId: string;
  plan: string;
  data: ProjectPanelData;
  brief: Brief | null;
  flushRef: RefObject<BriefFlush | null>;
  uploads: ProjectUploads;
  instructions: string;
  onInstructions: (value: string) => void;
  disabled: boolean;
  onBriefSaved: (brief: Brief) => void;
}) {
  return (
    <div className="divide-y divide-line">
      <section id={SECTION_ID.instructions} className="scroll-mt-4 pb-4">
        <label htmlFor="next-step-instructions-input" className="block text-sm font-semibold text-ink">
          {NEXT_STEP_COPY.instructionsLabel}
        </label>
        <textarea
          id="next-step-instructions-input"
          value={instructions}
          onChange={(e) => onInstructions(e.target.value)}
          placeholder={NEXT_STEP_COPY.instructionsPlaceholder}
          maxLength={MAX_INSTRUCTIONS_LENGTH}
          rows={2}
          disabled={disabled}
          aria-describedby="next-step-instructions-hint"
          className="mt-1.5 w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60"
        />
        <p id="next-step-instructions-hint" className="mt-1 text-xs leading-snug text-faint">
          {NEXT_STEP_COPY.instructionsHint}
        </p>
      </section>

      <div id={SECTION_ID.details} className="scroll-mt-4 py-4">
        <ProjectBrief
          projectId={projectId}
          initialBrief={brief}
          briefRaw={data.brief.raw}
          price={data.brief.price}
          analysisAvailable={data.brief.analysisAvailable}
          plan={plan}
          flushRef={flushRef}
          onSaved={onBriefSaved}
        />
      </div>

      <div id={SECTION_ID.files} className="scroll-mt-4 pt-4">
        {uploads.enabled ? <ProjectFiles uploads={uploads} /> : <UploadEntry projectId={projectId} state={data.uploads.state} />}
        {uploads.enabled && data.figures && <FiguresPanel projectId={projectId} uploads={uploads} config={data.figures} className="mt-6 border-t border-line pt-4" />}
        {uploads.enabled && data.results && (
          <div id={SECTION_ID.results} className="scroll-mt-4">
            <ResultsPanel projectId={projectId} uploads={uploads} config={data.results} className="mt-6 border-t border-line pt-4" />
          </div>
        )}
      </div>
    </div>
  );
}
