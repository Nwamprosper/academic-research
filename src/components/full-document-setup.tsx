"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { setCitationStyleAction } from "@/lib/actions/citation-style";
import { startFullDocumentAction } from "@/lib/actions/full-document";
import { PLANS_HREF } from "@/lib/billing/links";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { OUTPUT_COPY } from "@/lib/copy";
import type { SetupView } from "@/lib/full-document/setup-view";
import { choiceLines, clearSetupChoices, DEFAULT_CHOICES, readSetupChoices, type SetupChoices } from "@/lib/full-document/setup-choices";
import { MAX_SETUP_TEXT } from "@/lib/full-document/types";
import { AlertIcon, CheckIcon, LockIcon, UploadIcon } from "./icons";
import { Loader } from "./loader";
import { Button, Card, FormMessage, Label, Textarea, buttonClass, cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";
import { useUpgradePrompt } from "./upgrade-prompt";

const S = FULL_DOCUMENT_COPY.setup;

/** The setup screen of a full document: your details, your format, what happens next, then Start project. */
export function FullDocumentSetup({ view }: { view: SetupView }) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const [choices, setChoices] = useState<SetupChoices>(DEFAULT_CHOICES);
  const [instructions, setInstructions] = useState("");
  const [showInstructions, setShowInstructions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [styleSaved, setStyleSaved] = useState(false);
  const [upTo, setUpTo] = useState<number | null>(null);
  const [pending, startTransition] = useSafeTransition();
  const [stylePending, startStyle] = useSafeTransition();
  const failed = () => setError(FULL_DOCUMENT_COPY.errors.generic);
  const part = view.parts.find((p) => p.upTo === upTo) ?? null;
  const canStart = part ? part.canStart : view.canStart;
  const blockedMessage = part ? part.blockedMessage : view.blockedMessage;
  const later = part?.upTo ? new Set(view.steps.map((s) => s.key).filter((key) => !part.keys.includes(key))) : null;
  const shortOfSources = view.sources.have < view.sources.need;
  const startBlockedReason = !view.briefConfirmed
    ? S.basicsMissing
    : shortOfSources
      ? S.sourcesShort(view.sources.need, view.sources.have)
      : !canStart
        ? blockedMessage
        : null;
  const guideDiffers = view.format.guideStyle && view.format.guideStyle !== view.format.projectStyle && !styleSaved;
  const detailsHref = `/projects/${view.projectId}/documents/new/details`;
  const filled = view.basics.filter((b) => b.value).length;
  const questions = choiceLines(choices.questions);
  const hypotheses = choiceLines(choices.hypotheses);

  useEffect(() => {
    // The details page keeps the study choices in the browser session; read them after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChoices(readSetupChoices(view.projectId));
  }, [view.projectId]);

  function start() {
    setError(null);
    if (view.upgrade) {
      openUpgrade({ reason: "NEED_UPGRADE" });
      return;
    }
    startTransition(async () => {
      const result = await startFullDocumentAction(view.projectId, {
        studyType: choices.studyType,
        supervisor: view.supervisor,
        researchQuestions: questions,
        hypotheses,
        instructions,
        ...(part?.upTo ? { upTo: part.upTo } : {}),
      });
      if (result.ok || result.documentId) {
        clearSetupChoices(view.projectId);
        router.push(`/projects/${view.projectId}/documents/${result.documentId}`);
        return;
      }
      if (result.upgrade) openUpgrade({ reason: "NEED_UPGRADE" });
      // Needs Input: name what is missing, not only that something is.
      const missing = result.needs?.map((n) => n.label).join(", ");
      setError(missing ? `${result.message} (${missing})` : result.message);
    }, failed);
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
    }, failed);
  }

  return (
    <div className="space-y-5">
      <Card className={cx(view.higherDegree && "border-accent/40 ring-1 ring-accent/20")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <StepNumber n={1} done={view.briefConfirmed} />
              {S.detailsTitle}
            </h2>
            <p className="mt-1 text-xs text-muted">{S.detailsFilled(filled, view.basics.length)}</p>
          </div>
          <Link href={detailsHref} className={buttonClass(view.briefConfirmed ? "secondary" : "primary", "md")}>
            {view.briefConfirmed ? S.basicsEdit : S.addDetails}
          </Link>
        </div>
        {!view.briefConfirmed && <p className="mt-3 rounded-lg bg-paywall-bg px-3 py-2 text-sm text-paywall">{S.basicsMissing}</p>}
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {view.basics.map((b) => (
            <div key={b.label}>
              <dt className="text-xs font-medium text-faint">{b.label}</dt>
              <dd className={cx("mt-0.5", b.value ? "text-ink" : "italic text-faint")}>{b.value ?? S.notGiven}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-muted">
          <span>{S.studyTypeShort(S.studyTypes[choices.studyType].label)}</span>
          {view.higherDegree && questions.length > 0 && <span>{S.questionsCount(questions.length)}</span>}
          {view.higherDegree && hypotheses.length > 0 && <span>{S.hypothesesCount(hypotheses.length)}</span>}
        </p>
      </Card>

      <Card>
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <StepNumber n={2} done />
          {S.formatTitle}
        </h2>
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
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <StepNumber n={3} done={false} />
          {S.nextTitle}
        </h2>
        {view.preview && (
          <div className="mt-3 rounded-xl bg-accent-soft px-3 py-2 text-xs leading-relaxed text-accent-ink">
            <p className="font-semibold">{S.previewTitle}</p>
            <p className="mt-0.5">{S.previewNote(view.previewFirst)}</p>
          </div>
        )}
        {view.parts.length > 0 && (
          <fieldset className="mt-3">
            <legend className="text-sm font-semibold text-ink">{S.parts.title}</legend>
            <p className="mt-0.5 text-xs text-muted">{S.parts.hint}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {view.parts.map((p) => {
                const selected = p.upTo === upTo;
                return (
                  <label
                    key={p.upTo ?? "all"}
                    className={cx(
                      "flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-sm transition-colors",
                      selected ? "border-accent bg-accent-soft" : "border-line hover:bg-sunken",
                    )}
                  >
                    <input type="radio" name="document-part" className="mt-1 accent-accent" checked={selected} onChange={() => setUpTo(p.upTo)} />
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">{p.label}</span>
                      <span className={cx("block text-xs tabular-nums", p.canStart ? "text-muted" : "text-paywall")}>{S.parts.price(p.price)}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        <ol className="mt-3 space-y-2">
          {view.steps.map((step) => {
            const deferred = Boolean(later?.has(step.key));
            const dim = step.locked || deferred;
            return (
              <li key={step.key} className="flex items-start gap-2 text-sm">
                {dim ? (
                  <LockIcon className="mt-0.5 size-4 shrink-0 text-faint" />
                ) : step.upload ? (
                  <UploadIcon className="mt-0.5 size-4 shrink-0 text-accent" />
                ) : (
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-faint" />
                )}
                <span className={dim ? "text-faint" : step.upload ? "font-semibold text-ink" : "text-muted"}>
                  {step.text}
                  {step.locked && <span className="sr-only"> ({S.lockedStep})</span>}
                  {deferred && <span className="sr-only"> ({S.parts.later})</span>}
                </span>
              </li>
            );
          })}
        </ol>
        {view.uploadTitles.length > 0 && <p className="mt-3 rounded-xl bg-accent-soft px-3 py-2 text-xs leading-relaxed text-accent-ink">{S.uploadNote(view.uploadTitles.join(" and "))}</p>}
        {view.higherDegree && <p className="mt-2 text-xs text-muted">{S.approvalNote}</p>}

        <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
          <div>
            <h3 className="text-xs font-medium text-faint">{S.sourcesTitle}</h3>
            <p className={cx("mt-0.5 text-sm", shortOfSources ? "text-paywall" : "text-ink")}>
              {shortOfSources ? S.sourcesShort(view.sources.need, view.sources.have) : S.sources(view.sources.have)}
            </p>
          </div>
          <div>
            <h3 className="text-xs font-medium text-faint">{S.costTitle}</h3>
            <p className="mt-0.5 text-sm text-ink">
              {view.preview ? S.previewCost(view.price, view.fullPrice) : part?.upTo ? S.parts.partCost(part.price, view.fullPrice) : S.cost(view.price)}
            </p>
          </div>
        </div>
        {blockedMessage && !view.upgrade && (
          <p className="mt-3 flex items-start gap-2 text-xs text-paywall">
            <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
            {blockedMessage}
          </p>
        )}

        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowInstructions((v) => !v)}
            aria-expanded={showInstructions}
            aria-controls="setup-instructions-panel"
            className="text-sm font-semibold text-accent-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
          >
            {showInstructions ? S.instructionsHide : `+ ${S.instructionsToggle}`}
          </button>
          {showInstructions && (
            <div id="setup-instructions-panel" className="mt-2">
              <Label htmlFor="setup-instructions" className="sr-only">
                {S.instructionsLabel}
              </Label>
              <Textarea
                id="setup-instructions"
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                maxLength={MAX_SETUP_TEXT}
                placeholder={S.instructionsHint}
              />
            </div>
          )}
        </div>
      </Card>

      {error && <FormMessage error={error} />}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        {view.upgrade ? (
          <Link href={PLANS_HREF} className={buttonClass("primary", "lg")}>
            {S.upgrade}
          </Link>
        ) : (
          <>
            {startBlockedReason && (
              <p id="start-blocked" className="text-sm text-muted sm:max-w-sm sm:text-right">
                {startBlockedReason}
              </p>
            )}
            <Button
              type="button"
              size="lg"
              onClick={start}
              disabled={pending || Boolean(startBlockedReason) || !canStart}
              aria-describedby={startBlockedReason ? "start-blocked" : undefined}
            >
              {pending ? <Loader label={S.starting} showLabel /> : view.preview ? S.startPreview : S.start}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function StepNumber({ n, done }: { n: number; done: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
        done ? "bg-accent text-on-accent" : "border border-line-strong text-muted",
      )}
    >
      {done ? <CheckIcon className="size-3.5" /> : n}
    </span>
  );
}
