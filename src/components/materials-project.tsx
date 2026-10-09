"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { saveOwnWorkAction } from "@/lib/actions/brief";
import { findPapersForMaterialsAction } from "@/lib/actions/search";
import { initialFormState } from "@/lib/actions/state";
import type { NextStepPricing } from "@/lib/billing/types";
import { maxLengthOf, type Brief } from "@/lib/brief/schema";
import { OUTPUT_COPY } from "@/lib/copy";
import { ERROR_COPY } from "@/lib/copy/loading";
import { MATERIALS_COPY as C } from "@/lib/copy/materials";
import { materialsProblem } from "@/lib/projects/materials";
import type { MaterialsFirstType } from "@/lib/work-types";
import { Loader } from "./loader";
import type { ProjectPanelData } from "./next-step-bar";
import { ProjectBrief, type BriefFlush } from "./project-brief";
import { FiguresPanel } from "./figures-panel";
import { ResultsPanel } from "./results-panel";
import { ProjectFiles, useProjectUploads } from "./project-files";
import { OutputList, type OutputItem } from "./project-outputs";
import { buttonClass, cx, FormMessage, Input, Textarea } from "./ui";
import { UploadEntry } from "./upload-entry";
import { useDictation } from "./use-dictation";
import { useSafeTransition } from "./use-safe-transition";
import { VoiceInputButton } from "./voice-input-button";

const MAX_OWN_WORK = maxLengthOf("own_work");

/** What the app read from the project's format guide (Other institution-specific document). */
export type GuideView = { name: string; summary: string; chapters: string[] };

function GuideRead({ guide }: { guide: GuideView | null }) {
  if (!guide) return <p className="mt-4 rounded-xl bg-sunken px-4 py-3 text-xs leading-relaxed text-muted">{C.guideNone}</p>;
  return (
    <div className="mt-4 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3">
      <p className="text-xs font-semibold text-accent-ink">{C.guideRead(guide.name)}</p>
      <p className="mt-1 text-sm text-ink">{guide.summary}</p>
      {guide.chapters.length > 0 && (
        <>
          <p className="mt-3 text-xs font-semibold text-ink">{C.guideChapters}</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-ink">
            {guide.chapters.map((title, i) => (
              <li key={`${i}-${title}`}>{title}</li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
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

function PapersSearch({ projectId, topic, onCancel }: { projectId: string; topic: string; onCancel: () => void }) {
  const search = useMemo(() => findPapersForMaterialsAction.bind(null, projectId), [projectId]);
  const [state, action, searching] = useActionState(search, initialFormState);
  return (
    <form action={action} className="mt-4 space-y-3">
      <label htmlFor="materials-topic" className="block text-xs font-semibold text-ink">
        {C.topicLabel}
      </label>
      <Input id="materials-topic" name="query" defaultValue={topic} placeholder={C.topicPlaceholder} maxLength={300} required disabled={searching} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={searching} className={buttonClass("primary", "md")}>
          {searching ? <Loader label={C.searching} showLabel /> : C.search}
        </button>
        <button type="button" onClick={onCancel} disabled={searching} className={buttonClass("ghost", "md")}>
          {C.cancel}
        </button>
      </div>
      <FormMessage error={state.error} />
    </form>
  );
}

/**
 * Materials page of a materials-first project: Project details, the student's files and description, then
 * the choice between adding research papers and writing from the materials only.
 */
export function MaterialsProject({
  projectId,
  workType,
  pricing,
  data,
  prefill,
  outputs,
  ownWork,
  topic,
  papers,
  guide = null,
}: {
  projectId: string;
  workType: MaterialsFirstType;
  pricing: NextStepPricing;
  data: ProjectPanelData;
  prefill: Brief | null;
  outputs: OutputItem[];
  ownWork: string;
  topic: string;
  /** Picked papers and the latest search, when the student has already looked for papers. */
  papers: { picked: number; searchId: string | null };
  guide?: GuideView | null;
}) {
  const router = useRouter();
  const uploads = useProjectUploads(projectId, pricing.plan, data.uploads.config);
  const flushBrief = useRef<BriefFlush | null>(null);
  const [description, setDescription] = useState(ownWork);
  const [savedDescription, setSavedDescription] = useState(ownWork);
  const [saveState, setSaveState] = useState<"idle" | "saved">("idle");
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [saving, runSave] = useSafeTransition();
  const [continuing, runContinue] = useSafeTransition();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation({ value: description, onChange: setDescription, maxLength: MAX_OWN_WORK, inputRef: textRef });

  const readyFiles = uploads.files.filter((f) => f.status === "ready").length;
  const processingFiles = uploads.files.filter((f) => f.status === "uploaded" || f.status === "processing").length + uploads.uploads.length;
  const dirty = description.trim() !== savedDescription.trim();
  const busy = saving || continuing;
  const guideFirst = workType === "institution-document";
  const guideKey = uploads.files
    .filter((f) => f.role === "format_guide" && f.status === "ready")
    .map((f) => f.id)
    .join(",");
  const shownGuideKey = useRef(guideKey);
  useEffect(() => {
    if (!guideFirst || guideKey === shownGuideKey.current) return;
    shownGuideKey.current = guideKey;
    router.refresh();
  }, [guideFirst, guideKey, router]);

  async function persistDescription(): Promise<boolean> {
    if (!dirty) return true;
    const result = await saveOwnWorkAction(projectId, description);
    if (!result.ok) {
      setMessage({ text: result.message, error: true });
      return false;
    }
    setSavedDescription(result.text);
    setDescription(result.text);
    return true;
  }

  function saveDescription() {
    dictation.accept();
    setMessage(null);
    runSave(
      async () => {
        if (await persistDescription()) setSaveState("saved");
      },
      () => setMessage({ text: ERROR_COPY.action, error: true }),
    );
  }

  function ready(): boolean {
    const problem = materialsProblem({ readyFiles, processingFiles, description });
    setMessage(problem ? { text: problem } : null);
    return !problem;
  }

  function openSearch() {
    dictation.accept();
    if (!ready()) return;
    runContinue(
      async () => {
        await flushBrief.current?.();
        if (await persistDescription()) setSearching(true);
      },
      () => setMessage({ text: ERROR_COPY.action, error: true }),
    );
  }

  function continueOwn() {
    dictation.accept();
    if (!ready()) return;
    runContinue(
      async () => {
        await flushBrief.current?.();
        if (await persistDescription()) router.push(`/projects/${projectId}/documents/new`);
      },
      () => setMessage({ text: ERROR_COPY.action, error: true }),
    );
  }

  const files = uploads.enabled ? (
    <>
      <ProjectFiles uploads={uploads} />
      {data.figures && <FiguresPanel projectId={projectId} uploads={uploads} config={data.figures} className="mt-6 border-t border-line pt-4" />}
      {data.results && <ResultsPanel projectId={projectId} uploads={uploads} config={data.results} className="mt-6 border-t border-line pt-4" />}
    </>
  ) : (
    <UploadEntry projectId={projectId} state={data.uploads.state} />
  );
  const details = (
    <Step title={guideFirst ? C.stepGuideDetails : C.stepDetails} hint={C.stepDetailsHint}>
      <ProjectBrief
        projectId={projectId}
        initialBrief={data.brief.initial}
        briefRaw={data.brief.raw}
        price={data.brief.price}
        analysisAvailable={data.brief.analysisAvailable}
        plan={pricing.plan}
        variant="research"
        prefill={prefill}
        showHeader={false}
        flushRef={flushBrief}
      />
    </Step>
  );

  return (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-5">
        <p className="max-w-2xl text-sm leading-relaxed text-muted">{C.intro[workType]}</p>

        {guideFirst ? (
          <>
            <Step title={C.stepGuide} hint={C.guideHint}>
              {files}
              <GuideRead guide={guide} />
            </Step>
            {details}
          </>
        ) : (
          <>
            {details}
            <Step title={C.stepFiles} hint={C.stepFilesHint}>
              {files}
            </Step>
          </>
        )}

        <Step title={C.stepDescribe} hint={C.describeHint}>
          <label htmlFor="materials-description" className="sr-only">
            {C.describeLabel}
          </label>
          <div className="relative">
            <Textarea
              id="materials-description"
              ref={textRef}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setSaveState("idle");
              }}
              rows={6}
              maxLength={MAX_OWN_WORK}
              placeholder={C.describePlaceholder}
              disabled={busy}
              readOnly={dictation.listening}
              className="resize-y pb-11"
            />
            <div className="absolute bottom-2 right-2">
              <VoiceInputButton dictation={dictation} placement="above" disabled={busy} />
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs tabular-nums text-faint">{C.descriptionCount(description.length, MAX_OWN_WORK)}</span>
            <div className="flex items-center gap-2">
              {saveState === "saved" && !dirty && <span className="text-xs text-muted">{C.descriptionSaved}</span>}
              <button type="button" onClick={saveDescription} disabled={busy || !dirty} className={buttonClass("secondary", "sm")}>
                {saving ? <Loader label={C.savingDescription} showLabel /> : C.saveDescription}
              </button>
            </div>
          </div>
        </Step>

        <section className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
          <h2 className="text-sm font-semibold text-ink">{C.papersTitle}</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">{C.papersHint}</p>
          {papers.searchId && (
            <p className="mt-3 text-sm text-ink">
              {C.picked(papers.picked)}
              {" · "}
              <Link href={`/projects/${projectId}/searches/${papers.searchId}`} className="font-semibold text-accent-ink underline-offset-2 hover:underline">
                {C.viewPapers}
              </Link>
            </p>
          )}
          {searching ? (
            <PapersSearch projectId={projectId} topic={topic} onCancel={() => setSearching(false)} />
          ) : (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={openSearch} disabled={busy} className={buttonClass("secondary", "lg")}>
                {C.addPapers}
              </button>
              <button type="button" onClick={continueOwn} disabled={busy} className={buttonClass("primary", "lg")}>
                {continuing ? <Loader label={C.continueOwn} showLabel /> : C.continueOwn}
              </button>
            </div>
          )}
          {message && (
            <p role={message.error ? "alert" : "status"} className={cx("mt-3 text-sm leading-relaxed", message.error ? "text-danger" : "text-ink")}>
              {message.text}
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
