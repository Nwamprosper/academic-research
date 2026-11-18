"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { acceptFiguresAction, listFiguresAction } from "@/lib/actions/figures";
import { saveWizardAction } from "@/lib/actions/brief";
import { startGenerationAction } from "@/lib/actions/generations";
import { PLANS_HREF } from "@/lib/billing/links";
import { documentState, opensUpgradeScreen } from "@/lib/billing/locks";
import { WALLET_EVENT, type NextStepPricing, type ReasonCode } from "@/lib/billing/types";
import { COMPANY_FACT_FIELDS, EXPERIENCE_FIELDS, maxLengthOf, type Brief, type BriefField } from "@/lib/brief/schema";
import { acknowledgementDraft, dedicationDraft } from "@/lib/it-report/front-pages";
import { NEXT_STEP_COPY, OUTPUT_COPY } from "@/lib/copy";
import { COINS_COPY, suggestsUpgrade } from "@/lib/copy/coins";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { ERROR_COPY } from "@/lib/copy/loading";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { FiguresPanel } from "./figures-panel";
import { LockIcon } from "./icons";
import { Loader } from "./loader";
import type { ProjectPanelData } from "./next-step-bar";
import { ProjectFiles, useProjectUploads } from "./project-files";
import { OrganogramUpload } from "./organogram-upload";
import { OutputList, type OutputItem } from "./project-outputs";
import { Input, Label, Textarea, buttonClass, cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";
import { useUpgradePrompt } from "./upgrade-prompt";
import { UploadEntry } from "./upload-entry";

const W = IT_REPORT_COPY.wizard;
const TOTAL = W.steps.length;
const SAVE_DELAY_MS = 800;

/** Fields saved on each step (the photos and write steps have none). */
const STEP_FIELDS: BriefField[][] = [
  ["student_name", "matric_number", "institution", "faculty", "department", "programme", "level", "supervisor", "start_date", "end_date", "writing_style", "dedication_text", "acknowledgement_text"],
  ["training_organization", "location", "company_description", "unit", ...COMPANY_FACT_FIELDS],
  [...EXPERIENCE_FIELDS, "weekly_log"],
  [],
  [],
];

type Message = { text: string; upgrade?: boolean; error?: boolean };
type SaveState = "idle" | "saving" | "saved";

function startStep(brief: Brief | null): number {
  const n = Number(brief?.wizard_step);
  return Number.isInteger(n) && n >= 1 && n <= TOTAL ? n - 1 : 0;
}

/**
 * Industrial training (SIWES) report wizard: your details, the company, your experience (all optional),
 * photos (optional), then write. Every step is saved as you go, so you can leave and come back. The report is
 * written from the answers and photos alone; the finished report opens on its own page to preview and download.
 */
export function SiwesWizard({
  projectId,
  pricing,
  data,
  prefill,
  outputs,
}: {
  projectId: string;
  pricing: NextStepPricing;
  data: ProjectPanelData;
  /** Unconfirmed details typed on home (organisation). */
  prefill: Brief | null;
  outputs: OutputItem[];
}) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const uploads = useProjectUploads(projectId, pricing.plan, data.uploads.config);
  const start = data.brief.initial ?? prefill;
  const [values, setValues] = useState<Partial<Record<BriefField, string>>>(() => ({ ...(start ?? {}) }));
  const [step, setStep] = useState(() => startStep(data.brief.initial));
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [photosOk, setPhotosOk] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, startTransition] = useSafeTransition();
  const price = pricing["it-report"];
  const locked = documentState(price) === "locked";
  const dirty = useRef<Set<BriefField>>(new Set());
  const timer = useRef<number | null>(null);
  const latest = useRef(values);
  useEffect(() => {
    latest.current = values;
  }, [values]);

  const save = useCallback(
    async (nextStep?: number) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = null;
      const patch: Record<string, string> = {};
      for (const field of dirty.current) patch[field] = latest.current[field] ?? "";
      if (nextStep !== undefined) patch.wizard_step = String(nextStep + 1);
      if (!Object.keys(patch).length) return true;
      dirty.current = new Set();
      setSaveState("saving");
      const result = await saveWizardAction(projectId, patch).catch(() => null);
      if (!result?.ok) {
        for (const field of Object.keys(patch)) dirty.current.add(field as BriefField);
        setSaveState("idle");
        return false;
      }
      setSaveState("saved");
      return true;
    },
    [projectId],
  );

  function change(field: BriefField, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    dirty.current.add(field);
    setSaveState("idle");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), SAVE_DELAY_MS);
  }

  // Save on leaving the page too.
  useEffect(() => {
    const flush = () => void save();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [save]);

  function go(to: number) {
    setMessage(null);
    startTransition(async () => {
      await save(to);
      setStep(to);
      window.scrollTo({ top: 0 });
    }, () => setMessage({ text: ERROR_COPY.action, error: true }));
  }

  function explain(reason: ReasonCode, text: string) {
    setMessage({ text, upgrade: suggestsUpgrade(reason) });
    if (opensUpgradeScreen(reason)) openUpgrade({ reason });
  }

  function write() {
    if (locked) return explain("NEED_UPGRADE", UPGRADE_COPY.availableOnPaid);
    if (price.blocked) return explain(price.blocked.reason, price.blocked.message);
    setMessage(null);
    startTransition(async () => {
      if (!(await save(step))) return setMessage({ text: ERROR_COPY.action, error: true });
      const result = await startGenerationAction(projectId, "it-report", {});
      if (result.ok) {
        router.push(`/projects/${projectId}/outputs/${result.outputId}`);
        return;
      }
      if (result.wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: result.wallet }));
      if (result.reason) explain(result.reason, result.message);
      else setMessage({ text: result.message || W.startFailed, error: true });
    }, () => setMessage({ text: ERROR_COPY.action, error: true }));
  }

  /** Photos step: confirm the photos in one go, then move on. Nothing to confirm when no photo was added. */
  function finishPhotos() {
    setMessage(null);
    startTransition(async () => {
      const added = (await listFiguresAction(projectId).catch(() => null))?.length ?? 0;
      if (added > 0 && !photosOk) return setMessage({ text: W.photosNeedConfirm });
      if (added > 0) await acceptFiguresAction(projectId);
      await save(4);
      setStep(4);
    }, () => setMessage({ text: ERROR_COPY.action, error: true }));
  }

  /** The wording shown (and exported) for a preliminary page the student has not edited. */
  function draftFor(name: BriefField): string {
    if (name === "dedication_text") return dedicationDraft();
    if (name === "acknowledgement_text") return acknowledgementDraft(values);
    return "";
  }

  function field(name: BriefField, long = false) {
    const id = `wiz-${name}`;
    const label = W.fields[name] ?? name;
    const draft = draftFor(name);
    const common = {
      id,
      // An untouched preliminary page shows its editable draft; it is saved only once the student edits it.
      value: values[name] || draft,
      placeholder: W.hints[name],
      onChange: (e: { target: { value: string } }) => change(name, e.target.value),
    };
    const max = maxLengthOf(name);
    return (
      <div key={name}>
        <Label htmlFor={id}>{label}</Label>
        {long ? <Textarea {...common} rows={draft ? 6 : 3} maxLength={max} /> : <Input {...common} maxLength={max} />}
      </div>
    );
  }

  const dots = (
    <ol className="flex items-center gap-2" aria-label={W.stepOf(step + 1, TOTAL)}>
      {W.steps.map((name, i) => (
        <li key={name} className="flex items-center gap-2">
          <span
            aria-current={i === step ? "step" : undefined}
            className={cx("grid size-6 place-items-center rounded-full text-xs font-semibold", i === step ? "bg-accent text-white" : i < step ? "bg-accent-soft text-accent-ink" : "bg-sunken text-faint")}
          >
            {i + 1}
          </span>
          <span className={cx("hidden text-xs sm:inline", i === step ? "font-semibold text-ink" : "text-faint")}>{name}</span>
        </li>
      ))}
    </ol>
  );

  const photos = uploads.enabled ? (
    <>
      {data.figures && <FiguresPanel projectId={projectId} uploads={uploads} config={data.figures} />}
      <label className="mt-4 flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" checked={photosOk} onChange={(e) => setPhotosOk(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
        {W.photosConfirm}
      </label>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-accent">{IT_REPORT_COPY.stepFiles}</summary>
        <p className="mt-1 text-xs text-muted">{IT_REPORT_COPY.stepFilesHint}</p>
        <div className="mt-3">
          <ProjectFiles uploads={uploads} />
        </div>
      </details>
    </>
  ) : (
    <UploadEntry projectId={projectId} state={data.uploads.state} />
  );

  const title = [W.detailsTitle, W.companyTitle, W.experienceTitle, W.photosTitle, W.writeTitle][step];
  const hint = [W.detailsHint, W.companyHint, W.experienceHint, W.photosHint, W.writeBody][step];

  return (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {dots}
          <span role="status" className="text-xs text-faint">
            {saveState === "saving" ? W.saving : saveState === "saved" ? W.saved : ""}
          </span>
        </div>

        <section className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">{hint}</p>

          {step === 0 && (
            <>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">{STEP_FIELDS[0].filter((f) => f !== "dedication_text" && f !== "acknowledgement_text" && f !== "writing_style").map((f) => field(f))}</div>
              <div className="mt-4 max-w-sm">
                <Label htmlFor="wiz-writing_style">{W.fields.writing_style}</Label>
                <select
                  id="wiz-writing_style"
                  value={values.writing_style === "impersonal" ? "impersonal" : "first"}
                  onChange={(e) => change("writing_style", e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink"
                >
                  <option value="first">{W.styleOptions.first}</option>
                  <option value="impersonal">{W.styleOptions.impersonal}</option>
                </select>
              </div>
              <div className="mt-6 border-t border-line pt-5">
                <h3 className="text-sm font-semibold text-ink">{W.prelimTitle}</h3>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">{W.prelimHint}</p>
                <div className="mt-4 space-y-4">
                  {field("dedication_text", true)}
                  {field("acknowledgement_text", true)}
                </div>
              </div>
            </>
          )}
          {step === 1 && (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {field("training_organization")}
              {field("location")}
              <div className="sm:col-span-2">{field("company_description", true)}</div>
              {field("unit")}
              {field("year_established")}
              {field("founder_name")}
              {field("year_registered")}
              {field("staff_count")}
              {field("company_director")}
              {field("company_supervisor")}
              <div className="sm:col-span-2">{field("company_history", true)}</div>
              <div className="sm:col-span-2">
                {uploads.enabled ? <OrganogramUpload projectId={projectId} maxBytes={uploads.config.maxImageBytes} /> : <UploadEntry projectId={projectId} state={data.uploads.state} />}
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="mt-5 space-y-4">
              {EXPERIENCE_FIELDS.map((f) => field(f, true))}
              <div>
                <Label htmlFor="wiz-weekly_log">{W.logbookLabel}</Label>
                <Textarea id="wiz-weekly_log" value={values.weekly_log ?? ""} onChange={(e) => change("weekly_log", e.target.value)} rows={5} maxLength={6000} />
              </div>
            </div>
          )}
          {step === 3 && <div className="mt-5">{photos}</div>}

          {step === 4 && (
            <div className="mt-5">
              <button
                type="button"
                onClick={write}
                disabled={pending}
                aria-disabled={locked || Boolean(price.blocked) || undefined}
                className={cx(buttonClass(locked ? "secondary" : "primary", "lg"), locked && "text-faint")}
              >
                {pending ? (
                  <Loader label={NEXT_STEP_COPY.starting} showLabel />
                ) : (
                  <>
                    {locked && <LockIcon className="size-4" />}
                    {IT_REPORT_COPY.start}
                  </>
                )}
              </button>
              {(locked || price.blocked) && <span className="ml-3 text-xs text-faint">{locked ? UPGRADE_COPY.availableOnPaid : COINS_COPY.reasonShort}</span>}
            </div>
          )}

          {message && (
            <p role={message.error ? "alert" : "status"} className={cx("mt-4 text-sm leading-relaxed", message.error ? "text-danger" : "text-ink")}>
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

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4">
            <button type="button" onClick={() => go(step - 1)} disabled={pending || step === 0} className={cx(buttonClass("ghost", "md"), step === 0 && "invisible")}>
              {W.back}
            </button>
            {step < TOTAL - 1 && (
              <div className="flex items-center gap-2">
                {step >= 2 && <span className="text-xs text-faint">{W.optional}</span>}
                <button type="button" onClick={step === 3 ? finishPhotos : () => go(step + 1)} disabled={pending} className={buttonClass("primary", "md")}>
                  {pending ? <Loader silent className="text-xs" /> : W.next}
                </button>
              </div>
            )}
          </div>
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
