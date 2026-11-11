import { QualityPanel } from "@/components/quality-panel";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, CheckIcon, ClockIcon, DownloadIcon, FileTextIcon, AlertIcon, BookmarkIcon, PencilIcon } from "@/components/icons";
import { OutputDocument, ReferenceList } from "@/components/output-document";
import { CitationExportButton } from "@/components/citation-export-button";
import { DownloadMenu } from "@/components/export-button";
import { FreeDocumentUpgrade } from "@/components/free-document-upgrade";
import { CopyButton, FailureCard, OutputStream, StillWriting, type RetryRequest } from "@/components/output-stream";
import { Badge, cx } from "@/components/ui";
import { RecentExports } from "@/components/recent-exports";
import { ReportChapters } from "@/components/report-chapters";
import { CitationStyleToggle } from "@/components/citation-style-toggle";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { EXPORT_COPY } from "@/lib/copy/export";
import { outlineUnits } from "@/lib/corrections/outline";
import { CORRECTABLE_TASKS, correctionsHref } from "@/lib/corrections/types";
import { listExports, loadReferencePapers } from "@/lib/export/queries";
import { appearanceOrder } from "@/lib/export/html";
import { citationStyleFor, styleReferences } from "@/lib/export/references";
import { getPlanConfig } from "@/lib/billing/config";
import { previewActions } from "@/lib/billing/gate";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { chapterVersions } from "@/lib/it-report/rewrite";
import { IT_REPORT_LOCKED_CHAPTERS } from "@/lib/it-report/chapters";
import { LockedChapters } from "@/components/locked-chapters";
import { DOCUMENT_ACTIONS, type ActionId } from "@/lib/billing/defaults";
import { exportFormatState, freeDocumentPromptDue, versionHistoryState } from "@/lib/billing/locks";
import { VersionHistory, type VersionRow } from "@/components/version-history";
import { VERSIONS_COPY } from "@/lib/copy/versions";
import { getVersion, listVersions, VERSION_LIMIT, versionReason } from "@/lib/versions/history";
import { isPaidPlan } from "@/lib/billing/logic";
import { OUTPUT_COPY } from "@/lib/copy";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { db } from "@/lib/db";
import { relativeDay } from "@/lib/format";
import {
  CHAPTER_KINDS,
  DECK_KINDS,
  HIDDEN_TASKS,
  outputKindOf,
  outputTitle,
  type OutputKind,
  type StoredReference,
  type StoredValidation,
  type SummaryFormat,
} from "@/lib/generation/types";
import { GenerationControls } from "@/components/generation-controls";
import { expireStaleGenerations } from "@/lib/generation/stale";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";
import { isSlideStyle, parseDeck } from "@/lib/presentation/schema";
import { PresentationPreview } from "@/components/presentation-preview";
import { DesignedDeckPreview } from "@/components/designed-deck-preview";
import { parseStoredDeck } from "@/lib/presentation/stored-deck";
import { decodeDeckOptions } from "@/lib/presentation/plan";
import { getCurrentUser, requireUser } from "@/lib/session";
import { storedBrief } from "@/lib/brief/schema";
import { screenLayout } from "@/lib/templates/layout";
import { chartViews } from "@/lib/analysis/service";
import { figureViews } from "@/lib/figures/service";
import { resolveProjectLayout } from "@/lib/templates/project-layout";
import { layoutParts } from "@/lib/templates/summary";
import { RatingPrompt } from "@/components/rating-prompt";
import { getFeedbackConfig } from "@/lib/feedback/config";
import { OutputManage } from "@/components/output-manage";
import { FollowUpQuestion } from "@/components/follow-up-question";
import { OUTPUT_MANAGE_COPY } from "@/lib/copy/outputs";

const BIG_BUTTON =
  "inline-flex h-13 items-center justify-center gap-2 rounded-2xl px-4 text-[0.9375rem] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-[0.98] motion-reduce:transform-none";

const ENDPOINT: Record<OutputKind, string> = {
  "lit-review": "literature-review",
  background: "background",
  summary: "summaries",
  qa: "questions",
  "it-report": "it-report",
  presentation: "presentation",
  results: "results",
  discussion: "discussion",
};

type Params = { params: Promise<{ id: string; outputId: string }>; searchParams?: Promise<{ version?: string | string[] }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const [{ id, outputId }, user] = await Promise.all([params, getCurrentUser()]);
  const output = user
    ? await db.generation.findFirst({
        where: { id: outputId, projectId: id, userId: user.id, task: { notIn: HIDDEN_TASKS } },
        select: { task: true, title: true, question: true },
      })
    : null;
  return { title: output ? outputTitle(output, outputKindOf(output.task), OUTPUT_COPY.titles) : OUTPUT_COPY.metaTitle };
}

export default async function OutputPage({ params, searchParams }: Params) {
  const { id: projectId, outputId } = await params;
  const versionParam = (await searchParams)?.version;
  const viewingId = typeof versionParam === "string" ? versionParam : null;
  const user = await requireUser();
  await expireStaleGenerations(new Date(), { id: outputId, userId: user.id });
  const [output, plan, account] = await Promise.all([
    db.generation.findFirst({
      where: { id: outputId, projectId, userId: user.id, task: { notIn: HIDDEN_TASKS } },
      include: {
        project: { select: { id: true, title: true, citationStyle: true, schoolFormat: true, projectType: true, briefJson: true, briefConfirmedAt: true, formatCache: true } },
      },
    }),
    getPlanConfig(user.plan),
    db.user.findUnique({ where: { id: user.id }, select: { freeUpgradePromptAt: true } }),
  ]);
  const exportLock = exportFormatState(plan, "pdf", user.planStatus);
  const docxLock = exportFormatState(plan, "docx", user.planStatus);
  const exports = output && exportLock === "open" ? await listExports(user.id, output.id) : [];
  const lapsedMessage = plan.canExport && user.planStatus === "lapsed" ? EXPORT_COPY.lapsed : undefined;
  if (!output) notFound();
  const paid = isPaidPlan(plan);
  const showFreePrompt = freeDocumentPromptDue({
    paid,
    promptShownAt: account?.freeUpgradePromptAt ?? null,
    coinAction: output.coinAction,
    status: output.status,
  });

  const kind = outputKindOf(output.task);
  const inProgress = output.status === "streaming" || output.status === "validating";
  const designed = DECK_KINDS.has(kind) ? parseStoredDeck(output.content) : null;
  const deck = DECK_KINDS.has(kind) && !designed ? parseDeck(output.content) : null;
  const anyDeck = Boolean(deck || designed);
  const retry: RetryRequest = {
    kind,
    format: kind === "summary" ? ((output.format as SummaryFormat | null) ?? undefined) : undefined,
    slideStyle: isSlideStyle(output.format) ? output.format : undefined,
    deckOptions: kind === "presentation" ? (({ slideCount, tone }) => ({ slideCount, tone }))(decodeDeckOptions(output.format, null)) : undefined,
    question: output.question ?? undefined,
    instructions: output.instructions ?? undefined,
    analysisRunId: output.analysisRunId ?? undefined,
  };
  const style = citationStyleFor(output.project);
  const storedRefs = (output.references as { entries?: StoredReference[] } | null)?.entries ?? [];
  const refs = style === "harvard" ? storedRefs : styleReferences(storedRefs, await loadReferencePapers(storedRefs), style, appearanceOrder(output.content ?? ""));
  const validation = output.validation as StoredValidation | null;
  const finished = (output.status === "complete" || output.status === "flagged") && output.content;
  const chaptered = CHAPTER_KINDS.has(kind);
  const itPreview = output.coinAction === "it-report-preview";
  const correctable =
    Boolean(finished) && !itPreview && (CORRECTABLE_TASKS as readonly string[]).includes(output.task) && outlineUnits(output.content ?? "").length > 0;
  const showHistory = (chaptered || correctable) && !itPreview;
  // A chaptered report lists only the sources it actually cites.
  const sourceRefs = chaptered ? refs.filter((r) => r.cited) : refs;
  const [versions, prices] =
    chaptered && finished
      ? await Promise.all([chapterVersions(user.id, output.id), previewActions(user.id, ["rewrite"])])
      : [[], null];
  const historyLocked = versionHistoryState(plan) !== "open" || user.planStatus === "lapsed";
  const [kept, viewing] =
    showHistory && finished && !historyLocked
      ? await Promise.all([listVersions(user.id, output.id), viewingId ? getVersion(user.id, output.id, viewingId) : null])
      : [[], null];
  const versionRows: VersionRow[] = kept.map((v) => ({
    id: v.id,
    reason: v.reason,
    chapter: v.section?.startsWith("chapter-") ? `Chapter ${v.section.slice(8).split("-")[0]}` : null,
    when: `${relativeDay(v.createdAt)}, ${v.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`,
    words: v.words,
  }));
  const when = `${relativeDay(output.createdAt)}, ${output.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  // Same layout as the PDF: cached readings of the format guide and the user's format text, else the offline reading (never a model call here).
  const { layout } = await resolveProjectLayout({
    kind,
    project: output.project,
    documentFormat: storedBrief(output.project)?.document_format,
    country: storedBrief(output.project)?.country,
    instructions: output.instructions,
    citationStyle: style,
    read: false,
  });
  const screen = screenLayout(layout);
  const [earlier, qaPrice] =
    kind === "qa" && finished
      ? await Promise.all([
          output.parentGenerationId
            ? db.generation.findFirst({ where: { id: output.parentGenerationId, userId: user.id, task: "qa" }, select: { id: true, question: true, title: true } })
            : null,
          previewActions(user.id, ["qa"]).then((p) => p.qa),
        ])
      : [null, null];
  const figures = output.content?.includes("[[figure:")
    ? (await Promise.all([figureViews(user.id, projectId), chartViews(user.id, output.content)])).flat()
    : undefined;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <Link
        href={`/projects/${projectId}`}
        title={output.project.title}
        className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]"
      >
        <ArrowLeftIcon className="size-4" />
        {OUTPUT_COPY.backToProject}
      </Link>

      <header className="mt-5 rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-center gap-x-3">
          {finished ? (
            <Badge tone={output.status === "complete" ? "oa" : "paywall"}>{OUTPUT_COPY.status[output.status]}</Badge>
          ) : (
            <span />
          )}
          <span className="ml-auto shrink-0 text-sm text-faint">{when}</span>
          <OutputManage projectId={projectId} outputId={output.id} title={output.title} />
        </div>
        <h1 className="mt-3 text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{outputTitle(output, kind, OUTPUT_COPY.titles)}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {[
            kind === "qa" ? OUTPUT_COPY.titles.qa : null,
            output.format ? OUTPUT_COPY.formatLabel[output.format] : null,
            !DECK_KINDS.has(kind) && (!chaptered || output.inputPaperIds.length > 0) ? OUTPUT_COPY.papersUsed(output.inputPaperIds.length) : null,
          ]
            .filter(Boolean)
            .map((part) => `${part}. `)
            .join("")}
          {finished && OUTPUT_COPY.disclosure}
        </p>
        {earlier && (
          <p className="mt-2 text-sm text-muted">
            <span className="font-semibold text-ink">{OUTPUT_MANAGE_COPY.followUp.earlier}:</span>{" "}
            <Link href={`/projects/${projectId}/outputs/${earlier.id}`} className="text-accent underline-offset-2 hover:underline">
              {outputTitle(earlier, "qa", OUTPUT_COPY.titles)}
            </Link>
          </p>
        )}
        {output.instructions && (
          <p className="mt-2 whitespace-pre-line break-words text-sm text-muted">
            <span className="font-semibold text-ink">{OUTPUT_COPY.yourInstructions}</span> {output.instructions}
          </p>
        )}
        {finished && !DECK_KINDS.has(kind) && (
          <ul className="mt-4 flex flex-wrap gap-2" title={EXPORT_COPY.layout.hint} aria-label={EXPORT_COPY.layout.label}>
            {layoutParts(layout.formatting).map((part) => (
              <li key={part} className="rounded-full bg-sunken px-3 py-1 text-xs font-medium text-muted">
                {part}
              </li>
            ))}
          </ul>
        )}
        {finished && anyDeck && !plan.documentKinds.includes("presentation") && (
          <p className="mt-4 text-sm text-muted">{PRESENTATION_COPY.downloadLocked}</p>
        )}
        {finished && designed && plan.documentKinds.includes("presentation") && (
          <a href={`/api/projects/${projectId}/outputs/${output.id}/pptx`} download className={cx(BIG_BUTTON, "mt-5 w-full bg-accent text-on-accent hover:bg-accent-hover")}>
            <DownloadIcon className="size-5" />
            {PRESENTATION_COPY.downloadPptx}
          </a>
        )}
        {finished && deck && plan.documentKinds.includes("presentation") && (
          <a href={`/api/projects/${projectId}/outputs/${output.id}/pdf`} download className={cx(BIG_BUTTON, "mt-5 w-full bg-accent text-on-accent hover:bg-accent-hover")}>
            <DownloadIcon className="size-5" />
            {PRESENTATION_COPY.download}
          </a>
        )}
        {finished && !DECK_KINDS.has(kind) && (
          <>
            <div className="mt-5 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
              <CopyButton content={output.content!} references={refs} className={cx(BIG_BUTTON, "border border-line-strong text-ink hover:bg-sunken")} />
              <DownloadMenu
                outputId={output.id}
                projectId={projectId}
                pdf={exportLock}
                docx={docxLock}
                projectStyle={style}
                lockedMessage={lapsedMessage}
                docxUpgradeMessage={UPGRADE_COPY.friction.docx}
                buttonClassName={cx(BIG_BUTTON, "w-full bg-accent text-on-accent hover:bg-accent-hover disabled:opacity-70")}
              />
            </div>
            {correctable && (
              <Link href={correctionsHref(projectId, output.id)} className={cx(BIG_BUTTON, "mt-3 w-full border border-line-strong text-ink hover:bg-sunken")}>
                <PencilIcon className="size-5" />
                {CORRECTIONS_COPY.button}
              </Link>
            )}
            {chaptered && prices && !itPreview && (
              <a href="#document-text" className="mt-3 inline-flex text-sm font-semibold text-accent hover:underline">
                {OUTPUT_COPY.rewriteChapter}
              </a>
            )}
            {lapsedMessage && <p className="mt-2 text-xs leading-relaxed text-muted">{lapsedMessage}</p>}
          </>
        )}
      </header>
      {finished && !DECK_KINDS.has(kind) && exports.length > 0 && (
        <div className="mt-4">
          <RecentExports exports={exports} />
        </div>
      )}
      {finished && showFreePrompt && <FreeDocumentUpgrade documentKind={DOCUMENT_ACTIONS[output.coinAction as ActionId] ?? "lit-review"} />}

      <div className="mt-6">
        {output.status === "pending" && (
          <OutputStream endpoint={`/api/projects/${projectId}/${ENDPOINT[kind]}`} outputId={output.id} projectId={projectId} layout={screen} />
        )}
        {inProgress && (
          <>
            <StillWriting />
            <GenerationControls outputId={output.id} mode="running" />
          </>
        )}
        {(output.status === "paused" || output.status === "cancelled") && <GenerationControls outputId={output.id} mode={output.status} />}
        {(output.status === "failed" || ((output.status === "complete" || output.status === "flagged") && !output.content)) && (
          <FailureCard message={output.error ?? OUTPUT_COPY.errors.failed} projectId={projectId} retry={retry} />
        )}
        {finished && DECK_KINDS.has(kind) && !anyDeck && (
          <FailureCard message={PRESENTATION_COPY.unreadable} projectId={projectId} retry={retry} />
        )}

        {finished && anyDeck && (
          <div className="space-y-6">
            <section aria-labelledby="slides" className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-8">
              <h2 id="slides" className="sr-only">
                {PRESENTATION_COPY.outputTitle}
              </h2>
              {designed ? <DesignedDeckPreview deck={designed} /> : deck ? <PresentationPreview deck={deck} /> : null}
              <p className="mt-6 border-t border-line pt-3 text-xs text-faint">{OUTPUT_COPY.disclosure}</p>
            </section>
            {refs.length > 0 && (
              <section aria-labelledby="sources" className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-8">
                <div className="flex items-center gap-2">
                  <BookmarkIcon className="size-4 text-oa" />
                  <h2 id="sources" className="text-xs font-semibold uppercase tracking-wide text-oa">
                    {OUTPUT_COPY.sourcesLabel}
                  </h2>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{PRESENTATION_COPY.sourcesNotice}</p>
                <div className="mt-3">
                  <ReferenceList references={refs} projectId={projectId} />
                </div>
              </section>
            )}
          </div>
        )}

        {finished && !DECK_KINDS.has(kind) && (
          <div className="space-y-6">
            <ValidationNotice validation={validation} status={output.status} citedByDesign={kind !== "results"} />

            <section aria-labelledby="document-text" className="rounded-2xl border border-line bg-surface shadow-soft">
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3 sm:px-8">
                <FileTextIcon className="size-4 text-accent" />
                <h2 id="document-text" className="text-xs font-semibold uppercase tracking-wide text-accent-ink">
                  {OUTPUT_COPY.documentLabel}
                </h2>
                {refs.length > 0 && (
                  <div className="ml-auto">
                    <CitationStyleToggle projectId={projectId} style={style} />
                  </div>
                )}
                {itPreview && <Badge tone="accent">{IT_REPORT_COPY.previewBadge}</Badge>}
                {plan.exportWatermark && (
                  <span className="select-none rounded-full bg-sunken px-2 py-0.5 text-[0.6875rem] font-medium text-faint">
                    {UPGRADE_COPY.watermark}
                  </span>
                )}
                <p className="w-full text-xs leading-relaxed text-muted">{OUTPUT_COPY.documentNotice}</p>
              </div>
              <article className="px-5 py-6 sm:px-8">
                {chaptered && prices ? (
                  <ReportChapters
                    markdown={output.content!}
                    references={refs}
                    projectId={projectId}
                    outputId={output.id}
                    versions={versions}
                    rewritePrice={prices.rewrite}
                    plan={plan.id}
                    layout={screen}
                    figures={figures}
                  />
                ) : (
                  <OutputDocument markdown={output.content!} references={refs} layout={screen} figures={figures} />
                )}
              </article>
              <p className="border-t border-line px-5 py-3 text-xs text-faint sm:px-8">{OUTPUT_COPY.disclosure}</p>
            </section>

            {showHistory && (
              <VersionHistory
                projectId={projectId}
                outputId={output.id}
                basePath={`/projects/${projectId}/outputs/${output.id}`}
                versions={versionRows}
                locked={historyLocked}
                limit={VERSION_LIMIT}
                viewing={viewing?.id ?? null}
              />
            )}
            {viewing && (
              <section id="version-view" aria-labelledby="version-view-title" className="rounded-2xl border border-dashed border-line bg-surface shadow-soft">
                <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3 sm:px-8">
                  <ClockIcon className="size-4 text-muted" />
                  <h2 id="version-view-title" className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {VERSIONS_COPY.reasons[versionReason(viewing.reason)]} ·{" "}
                    {`${relativeDay(viewing.createdAt)}, ${viewing.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}
                  </h2>
                </div>
                <article className="px-5 py-6 sm:px-8">
                  <OutputDocument markdown={viewing.content} references={refs} layout={screen} figures={figures} />
                </article>
              </section>
            )}

            {itPreview && (
              <LockedChapters
                title={IT_REPORT_COPY.lockedTitle}
                body={IT_REPORT_COPY.lockedBody}
                chapters={IT_REPORT_LOCKED_CHAPTERS.filter((c) => c.number != null).map((c) => `Chapter ${c.number}: ${c.title}`)}
              />
            )}

            {sourceRefs.length > 0 && (
              <section aria-labelledby="sources" className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-8">
                <div className="flex flex-wrap items-center gap-2">
                  <BookmarkIcon className="size-4 text-oa" />
                  <h2 id="sources" className="text-xs font-semibold uppercase tracking-wide text-oa">
                    {OUTPUT_COPY.sourcesLabel}
                  </h2>
                  {sourceRefs.some((r) => r.cited && r.basis !== "upload") && (
                    <div className="ml-auto">
                      <CitationExportButton projectId={projectId} outputId={output.id} state={exportFormatState(plan, "citations", user.planStatus)} />
                    </div>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {chaptered ? IT_REPORT_COPY.sourcesNotice : OUTPUT_COPY.sourcesNotice}
                </p>
                <h3 className="mt-5 text-lg font-bold tracking-tight text-ink">{OUTPUT_COPY.referencesHeading}</h3>
                <div className="mt-3">
                  <ReferenceList references={sourceRefs} projectId={projectId} />
                </div>
              </section>
            )}
            {qaPrice && <FollowUpQuestion projectId={projectId} outputId={output.id} coins={qaPrice.coins} />}
            {validation?.quality && finished && <QualityPanel quality={validation.quality} outputId={output.id} />}
            {!itPreview && <RatingPrompt outputId={output.id} trigger={kind === "summary" ? "summary" : "task"} workType={output.project.projectType ?? undefined} graceSeconds={(await getFeedbackConfig()).promptRules.sessionGraceSeconds} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** `citedByDesign`: false for a results write-up, whose sentences about the user's own data carry no citations. */
function ValidationNotice({ validation, status, citedByDesign }: { validation: StoredValidation | null; status: string; citedByDesign: boolean }) {
  if (!validation) return null;
  const f = OUTPUT_COPY.flags;
  const flags = [
    validation.invalidRefs > 0 && { count: String(validation.invalidRefs), text: f.short.invalid(validation.invalidRefs) },
    status === "flagged" &&
      citedByDesign &&
      validation.uncitedSentenceCount > 0 && { count: `${validation.uncitedSentenceCount}/${validation.sentenceCount}`, text: f.short.uncited },
    (validation.unmatchedNumbers?.length ?? 0) > 0 && { count: String(validation.unmatchedNumbers!.length), text: f.unmatchedNumbers(validation.unmatchedNumbers!) },
    validation.freeformCitations.length > 0 && { text: f.freeform },
    validation.unknownDois.length > 0 && { text: f.unknownDois },
    validation.papersWithoutText.length > 0 && {
      count: String(validation.papersWithoutText.length),
      text: f.short.noText(validation.papersWithoutText.length),
    },
    validation.lowRelevance && { text: f.lowRelevance },
    validation.regenerated && { text: f.regenerated },
  ].filter((x): x is { count?: string; text: string } => Boolean(x));

  if (status === "complete" && flags.length === 0) {
    return validation.validRefs + validation.repairedRefs > 0 ? (
      <p className="flex items-center gap-2 rounded-xl bg-oa-bg px-4 py-2.5 text-xs font-medium text-oa">
        <CheckIcon className="size-3.5" strokeWidth={2.4} />
        {OUTPUT_COPY.verified(validation.validRefs + validation.repairedRefs)}
      </p>
    ) : null;
  }
  return (
    <div role="note" className="rounded-2xl border border-paywall/30 bg-paywall-bg px-4 pt-4 sm:px-5">
      <p className="flex items-center gap-2.5 pb-3 text-[0.9375rem] font-semibold text-paywall">
        <AlertIcon className="size-4.5 shrink-0" />
        {f.title}
      </p>
      <ul>
        {flags.map((flag) => (
          <li key={flag.text} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3 border-t border-paywall/20 py-3.5 text-sm leading-relaxed text-ink">
            <span className="font-semibold tabular-nums text-paywall" aria-hidden={!flag.count}>
              {flag.count ?? "•"}
            </span>
            <span>{flag.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
