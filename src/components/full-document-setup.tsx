"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setCitationStyleAction } from "@/lib/actions/citation-style";
import { startFullDocumentAction } from "@/lib/actions/full-document";
import { PLANS_HREF } from "@/lib/billing/links";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { OUTPUT_COPY } from "@/lib/copy";
import type { SetupView } from "@/lib/full-document/setup-view";
import { MAX_SETUP_TEXT, STUDY_TYPES, type StudyType } from "@/lib/full-document/types";
import { AlertIcon, CheckIcon, UploadIcon } from "./icons";
import { Loader } from "./loader";
import { Button, Card, FormMessage, Input, Label, Textarea, buttonClass, cx } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

const S = FULL_DOCUMENT_COPY.setup;

const lines = (value: string) =>
  value
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);

/** The setup screen of a full document: details, format, study type, steps, cost and start. */
export function FullDocumentSetup({ view }: { view: SetupView }) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const [studyType, setStudyType] = useState<StudyType>("quantitative");
  const [supervisor, setSupervisor] = useState(view.supervisor);
  const [questions, setQuestions] = useState("");
  const [hypotheses, setHypotheses] = useState("");
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [styleSaved, setStyleSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const [stylePending, startStyle] = useTransition();
  const shortOfSources = view.sources.have < view.sources.need;
  const guideDiffers = view.format.guideStyle && view.format.guideStyle !== view.format.projectStyle && !styleSaved;

  function start() {
    setError(null);
    if (view.upgrade) {
      openUpgrade({ reason: "NEED_UPGRADE" });
      return;
    }
    startTransition(async () => {
      const result = await startFullDocumentAction(view.projectId, {
        studyType,
        supervisor,
        researchQuestions: lines(questions),
        hypotheses: lines(hypotheses),
        instructions,
      });
      if (result.ok) {
        router.push(`/projects/${view.projectId}/documents/${result.documentId}`);
        return;
      }
      if (result.documentId) {
        router.push(`/projects/${view.projectId}/documents/${result.documentId}`);
        return;
      }
      if (result.upgrade) openUpgrade({ reason: "NEED_UPGRADE" });
      setError(result.message);
    });
  }

  function applyGuideStyle() {
    if (!view.format.guideStyle) return;
    const style = view.format.guideStyle;
    startStyle(async () => {
      const result = await setCitationStyleAction(view.projectId, style);
      if (result.ok) {
        setStyleSaved(true);
        router.refresh();
      } else {
        setError(result.message);
      }
    });
  }

  return (
    <div className="space-y-5">
      <Card className={cx(view.higherDegree && "border-accent/40 ring-1 ring-accent/20")}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-ink">{S.basicsTitle}</h2>
          <Link href={`/projects/${view.projectId}`} className="text-xs font-semibold text-accent-ink hover:underline">
            {S.basicsEdit}
          </Link>
        </div>
        {!view.briefConfirmed && <p className="mt-2 rounded-lg bg-paywall-bg px-3 py-2 text-xs text-paywall">{S.basicsMissing}</p>}
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {view.basics.map((b) => (
            <div key={b.label}>
              <dt className="text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">{b.label}</dt>
              <dd className={cx("mt-0.5", b.value ? "text-ink" : "italic text-faint")}>{b.value ?? S.notGiven}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card>
        <h2 className="text-sm font-semibold text-ink">{S.formatTitle}</h2>
        <p className="mt-1.5 text-sm text-muted">{view.format.guideName ? S.formatGuide(view.format.guideName) : S.formatDefault}</p>
        <p className="mt-1 text-xs text-faint">{view.format.summary}</p>
        {guideDiffers && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-sunken px-3 py-2 text-xs text-ink">
            <span>{S.guideStyleDiffers(OUTPUT_COPY.styles[view.format.guideStyle!], OUTPUT_COPY.styles[view.format.projectStyle])}</span>
            <Button type="button" size="sm" variant="secondary" onClick={applyGuideStyle} disabled={stylePending}>
              {stylePending ? <Loader label={S.applyGuideStyle(OUTPUT_COPY.styles[view.format.guideStyle!])} /> : S.applyGuideStyle(OUTPUT_COPY.styles[view.format.guideStyle!])}
            </Button>
          </div>
        )}
        {styleSaved && <p className="mt-2 text-xs text-oa">{S.guideStyleSaved}</p>}
      </Card>

      <Card>
        <h2 className="text-sm font-semibold text-ink" id="study-type-label">
          {S.studyTypeTitle}
        </h2>
        <div role="radiogroup" aria-labelledby="study-type-label" className="mt-3 grid gap-2 sm:grid-cols-3">
          {STUDY_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={studyType === t}
              onClick={() => setStudyType(t)}
              className={cx(
                "rounded-xl border px-3 py-2.5 text-left transition-colors",
                studyType === t ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-line-strong",
              )}
            >
              <span className={cx("block text-sm font-semibold", studyType === t ? "text-accent-ink" : "text-ink")}>{S.studyTypes[t].label}</span>
              <span className="mt-0.5 block text-xs text-muted">{S.studyTypes[t].hint}</span>
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-4">
          <div>
            <Label htmlFor="setup-supervisor">{S.supervisorLabel}</Label>
            <Input id="setup-supervisor" value={supervisor} onChange={(e) => setSupervisor(e.target.value)} maxLength={200} />
            <p className="mt-1 text-[0.6875rem] text-faint">{S.supervisorHint}</p>
          </div>
          {view.higherDegree && (
            <>
              <div>
                <Label htmlFor="setup-questions">{S.questionsLabel}</Label>
                <Textarea id="setup-questions" rows={3} value={questions} onChange={(e) => setQuestions(e.target.value)} maxLength={4000} />
                <p className="mt-1 text-[0.6875rem] text-faint">{S.questionsHint}</p>
              </div>
              <div>
                <Label htmlFor="setup-hypotheses">{S.hypothesesLabel}</Label>
                <Textarea id="setup-hypotheses" rows={3} value={hypotheses} onChange={(e) => setHypotheses(e.target.value)} maxLength={4000} />
                <p className="mt-1 text-[0.6875rem] text-faint">{S.hypothesesHint}</p>
              </div>
            </>
          )}
          <div>
            <Label htmlFor="setup-instructions">{S.instructionsLabel}</Label>
            <Textarea id="setup-instructions" rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={MAX_SETUP_TEXT} />
            <p className="mt-1 text-[0.6875rem] text-faint">{S.instructionsHint}</p>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="text-sm font-semibold text-ink">{S.stepsTitle}</h2>
        <ol className="mt-3 space-y-1.5">
          {view.steps.map((step) => (
            <li key={step.key} className="flex items-start gap-2 text-sm">
              {step.upload ? <UploadIcon className="mt-0.5 size-4 shrink-0 text-accent" /> : <CheckIcon className="mt-0.5 size-4 shrink-0 text-faint" />}
              <span className={step.upload ? "font-semibold text-ink" : "text-muted"}>{step.text}</span>
            </li>
          ))}
        </ol>
        {view.uploadTitles.length > 0 && <p className="mt-3 rounded-xl bg-accent-soft px-3 py-2 text-xs leading-relaxed text-accent-ink">{S.uploadNote(view.uploadTitles.join(" and "))}</p>}
        {view.higherDegree && <p className="mt-2 text-xs text-muted">{S.approvalNote}</p>}
      </Card>

      <Card>
        <h2 className="text-sm font-semibold text-ink">{S.sourcesTitle}</h2>
        {shortOfSources ? (
          <p className="mt-1.5 text-sm text-muted">{S.sourcesShort(view.sources.need, view.sources.have)}</p>
        ) : (
          <p className="mt-1.5 text-sm text-muted">{S.sources(view.sources.have)}</p>
        )}
        <h2 className="mt-4 text-sm font-semibold text-ink">{S.costTitle}</h2>
        <p className="mt-1.5 text-sm text-muted">{S.cost(view.price)}</p>
        {view.blockedMessage && !view.upgrade && (
          <p className="mt-2 flex items-start gap-2 text-xs text-paywall">
            <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
            {view.blockedMessage}
          </p>
        )}
      </Card>

      {error && <FormMessage error={error} />}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {view.upgrade ? (
          <Link href={PLANS_HREF} className={buttonClass("primary", "lg")}>
            {S.upgrade}
          </Link>
        ) : (
          <Button type="button" size="lg" onClick={start} disabled={pending || shortOfSources || !view.briefConfirmed || !view.canStart}>
            {pending ? <Loader label={S.starting} showLabel /> : S.start}
          </Button>
        )}
      </div>
    </div>
  );
}
