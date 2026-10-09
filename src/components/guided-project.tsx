"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { startGenerationAction } from "@/lib/actions/generations";
import { PLANS_HREF } from "@/lib/billing/links";
import { documentState, opensUpgradeScreen } from "@/lib/billing/locks";
import { WALLET_EVENT, type NextStepPricing, type ReasonCode } from "@/lib/billing/types";
import type { Brief } from "@/lib/brief/schema";
import { NEXT_STEP_COPY, OUTPUT_COPY } from "@/lib/copy";
import { COINS_COPY, suggestsUpgrade } from "@/lib/copy/coins";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import { ERROR_COPY } from "@/lib/copy/loading";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { useSafeTransition } from "./use-safe-transition";
import { MAX_INSTRUCTIONS_LENGTH } from "@/lib/generation/types";
import { DEFAULT_SLIDE_STYLE, SLIDE_STYLES, type SlideStyle } from "@/lib/presentation/schema";
import { SLIDE_THEMES } from "@/lib/presentation/theme";
import { ChevronDownIcon, LockIcon } from "./icons";
import { Loader } from "./loader";
import type { ProjectPanelData } from "./next-step-bar";
import { ProjectBrief, type BriefFlush } from "./project-brief";
import { FiguresPanel } from "./figures-panel";
import { ResultsPanel } from "./results-panel";
import { ProjectFiles, useProjectUploads } from "./project-files";
import { OutputList, type OutputItem } from "./project-outputs";
import { buttonClass, cx } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";
import { UploadEntry } from "./upload-entry";

type GuidedType = "it-report" | "presentation";
type Message = { text: string; upgrade?: boolean; error?: boolean };

/** What blocks the primary button before anything is sent (null: ready to start). */
export function guidedStartProblem(input: {
  workType: GuidedType;
  briefConfirmed: boolean;
  readyFiles: number;
  processingFiles: number;
}): string | null {
  if (input.workType === "it-report") return input.briefConfirmed ? null : IT_REPORT_COPY.needBrief;
  if (input.readyFiles > 0) return null;
  return input.processingFiles > 0 ? PRESENTATION_COPY.stillPreparing : PRESENTATION_COPY.needFile;
}

function Step({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      {hint && <p className="mt-1 text-xs leading-relaxed text-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** A small slide drawn in the style's colours, so the choice is visible before anything is created. */
function StyleSwatch({ style }: { style: SlideStyle }) {
  const theme = SLIDE_THEMES[style];
  return (
    <span aria-hidden className="relative block aspect-video w-20 shrink-0 overflow-hidden rounded-md border border-line bg-white">
      {style === "studio" ? (
        <>
          <span className="absolute inset-y-0 left-0 w-[28%]" style={{ background: `#${theme.tones[0]}` }} />
          {theme.tones.slice(1).map((tone, i) => (
            <span key={tone} className="absolute size-3 rounded-full" style={{ background: `#${tone}`, right: `${8 + i * 9}%`, top: `${14 + i * 18}%` }} />
          ))}
          <span className="absolute bottom-[22%] left-[36%] h-[7%] w-[34%] rounded-full bg-black/15" />
        </>
      ) : (
        <>
          <span className="absolute left-[12%] top-[22%] h-[14%] w-[56%] bg-[#111]" />
          <span className="absolute left-[12%] top-[44%] h-[4%] w-[16%] bg-[#111]" />
          <span className="absolute bottom-[22%] left-[12%] h-[6%] w-[44%] bg-[#d4d4d4]" />
        </>
      )}
    </span>
  );
}

function SlideStylePicker({ value, onChange, disabled }: { value: SlideStyle; onChange: (style: SlideStyle) => void; disabled: boolean }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-semibold text-ink" id="slide-style-label">
        {PRESENTATION_COPY.styleLabel}
      </p>
      <div role="radiogroup" aria-labelledby="slide-style-label" className="mt-2 grid gap-2 sm:grid-cols-2">
        {SLIDE_STYLES.map((style) => {
          const copy = PRESENTATION_COPY.styles[style];
          const active = value === style;
          return (
            <button
              key={style}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(style)}
              className={cx(
                "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-60",
                active ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-line-strong",
              )}
            >
              <StyleSwatch style={style} />
              <span className="min-w-0">
                <span className={cx("block text-sm font-semibold", active ? "text-accent-ink" : "text-ink")}>{copy.name}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted">{copy.description}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Guided page of an IT report or presentation project: Project details, files, optional instructions and
 * one primary button. Student and Pro only; on Free the button opens the upgrade screen.
 */
export function GuidedProject({
  projectId,
  workType,
  pricing,
  data,
  prefill,
  outputs,
}: {
  projectId: string;
  workType: GuidedType;
  pricing: NextStepPricing;
  data: ProjectPanelData;
  /** Unconfirmed details typed on home (organisation or presentation title). */
  prefill: Brief | null;
  outputs: OutputItem[];
}) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const uploads = useProjectUploads(projectId, pricing.plan, data.uploads.config);
  const [briefConfirmed, setBriefConfirmed] = useState(Boolean(data.brief.initial));
  const flushBrief = useRef<BriefFlush | null>(null);
  const [instructions, setInstructions] = useState("");
  const [slideStyle, setSlideStyle] = useState<SlideStyle>(DEFAULT_SLIDE_STYLE);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, startTransition] = useSafeTransition();
  const price = pricing[workType];
  const locked = documentState(price) === "locked";
  const it = workType === "it-report";
  const readyFiles = uploads.files.filter((f) => f.status === "ready").length;
  const processingFiles = uploads.files.filter((f) => f.status === "uploaded" || f.status === "processing").length + uploads.uploads.length;

  function explain(reason: ReasonCode, text: string) {
    setMessage({ text, upgrade: suggestsUpgrade(reason) });
    if (opensUpgradeScreen(reason)) openUpgrade({ reason });
  }

  function start() {
    if (locked) {
      explain("NEED_UPGRADE", UPGRADE_COPY.availableOnPaid);
      return;
    }
    if (price.blocked) {
      explain(price.blocked.reason, price.blocked.message);
      return;
    }
    const extra = instructions.trim();
    if (extra.length > MAX_INSTRUCTIONS_LENGTH) {
      setMessage({ text: NEXT_STEP_COPY.instructionsTooLong(MAX_INSTRUCTIONS_LENGTH) });
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const saved = (await flushBrief.current?.()) ?? briefConfirmed;
      const problem = guidedStartProblem({ workType, briefConfirmed: saved || briefConfirmed, readyFiles, processingFiles });
      if (problem) {
        setMessage({ text: problem });
        return;
      }
      const result = await startGenerationAction(projectId, workType, {
        ...(extra ? { instructions: extra } : {}),
        ...(it ? {} : { slideStyle }),
      });
      if (result.ok) {
        router.push(`/projects/${projectId}/outputs/${result.outputId}`);
        return;
      }
      if (result.wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: result.wallet }));
      if (result.reason) explain(result.reason, result.message);
      else setMessage({ text: result.message, error: true });
    }, () => setMessage({ text: ERROR_COPY.action, error: true }));
  }

  const brief = (
    <ProjectBrief
      projectId={projectId}
      initialBrief={data.brief.initial}
      briefRaw={data.brief.raw}
      price={data.brief.price}
      analysisAvailable={data.brief.analysisAvailable}
      plan={pricing.plan}
      variant={it ? "it-report" : "research"}
      prefill={prefill}
      showHeader={false}
      flushRef={flushBrief}
      onSaved={() => setBriefConfirmed(true)}
    />
  );
  const files = uploads.enabled ? (
    <>
      <ProjectFiles uploads={uploads} />
      {data.figures && <FiguresPanel projectId={projectId} uploads={uploads} config={data.figures} className="mt-6 border-t border-line pt-4" />}
      {data.results && <ResultsPanel projectId={projectId} uploads={uploads} config={data.results} className="mt-6 border-t border-line pt-4" />}
    </>
  ) : (
    <UploadEntry projectId={projectId} state={data.uploads.state} />
  );
  const C = it ? IT_REPORT_COPY : PRESENTATION_COPY;

  return (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-5">
        <p className="max-w-2xl text-sm leading-relaxed text-muted">{it ? IT_REPORT_COPY.guideIntro : PRESENTATION_COPY.guideIntro}</p>

        {it ? (
          <>
            <Step title={IT_REPORT_COPY.stepDetails} hint={IT_REPORT_COPY.stepDetailsHint}>
              {brief}
            </Step>
            <Step title={IT_REPORT_COPY.stepFiles} hint={IT_REPORT_COPY.stepFilesHint}>
              {files}
            </Step>
          </>
        ) : (
          <>
            <Step title={PRESENTATION_COPY.stepFiles} hint={PRESENTATION_COPY.stepFilesHint}>
              {files}
            </Step>
            <details className="group rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-ink">
                {PRESENTATION_COPY.detailsTitle}
                <ChevronDownIcon className="size-4 text-faint transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-1 text-xs leading-relaxed text-muted">{PRESENTATION_COPY.detailsHint}</p>
              <div className="mt-4">{brief}</div>
            </details>
          </>
        )}

        <Step title={C.stepInstructions} hint={it ? undefined : PRESENTATION_COPY.instructionsHint}>
          <label htmlFor="guided-instructions" className="sr-only">
            {it ? IT_REPORT_COPY.instructionsLabel : C.stepInstructions}
          </label>
          <textarea
            id="guided-instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder={it ? IT_REPORT_COPY.instructionsPlaceholder : PRESENTATION_COPY.instructionsPlaceholder}
            maxLength={MAX_INSTRUCTIONS_LENGTH}
            rows={3}
            disabled={pending}
            className="w-full resize-y rounded-xl border border-line bg-canvas/60 px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60"
          />
        </Step>

        <section className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
          <h2 className="text-sm font-semibold text-ink">{it ? IT_REPORT_COPY.stepWrite : PRESENTATION_COPY.stepCreate}</h2>
          {!it && <SlideStylePicker value={slideStyle} onChange={setSlideStyle} disabled={pending} />}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={start}
              disabled={pending}
              aria-disabled={locked || Boolean(price.blocked) || undefined}
              className={cx(buttonClass(locked ? "secondary" : "primary", "lg"), locked && "text-faint")}
            >
              {pending ? (
                <Loader label={NEXT_STEP_COPY.starting} showLabel />
              ) : (
                <>
                  {locked && <LockIcon className="size-4" />}
                  {it ? IT_REPORT_COPY.start : PRESENTATION_COPY.create}
                </>
              )}
            </button>
            {(locked || price.blocked) && (
              <span className="text-xs text-faint">{locked ? UPGRADE_COPY.availableOnPaid : COINS_COPY.reasonShort}</span>
            )}
          </div>
          {message && (
            <p role={message.error ? "alert" : "status"} className={cx("mt-3 text-sm leading-relaxed", message.error ? "text-danger" : "text-ink")}>
              {message.text}
              {message.upgrade && (
                <>
                  {" "}
                  <Link href={PLANS_HREF} className="font-semibold text-accent-ink underline-offset-2 hover:underline">
                    {COINS_COPY.upgradeLink}
                  </Link>
                </>
              )}
            </p>
          )}
        </section>
      </div>

      <aside aria-label={OUTPUT_COPY.listTitle}>
        <div className="xl:sticky xl:top-20">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-ink">{OUTPUT_COPY.listTitle}</h2>
            <span className="text-xs tabular-nums text-faint">{outputs.length}</span>
          </div>
          <div className="mt-3 rounded-2xl bg-sunken/60 p-2">
            <OutputList projectId={projectId} outputs={outputs} />
          </div>
        </div>
      </aside>
    </div>
  );
}
