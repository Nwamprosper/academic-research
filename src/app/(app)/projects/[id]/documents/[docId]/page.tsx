import { GenerationChecklist } from "@/components/generation-checklist";
import type { CheckItem } from "@/lib/format/check";
import { QualityPanel } from "@/components/quality-panel";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DownloadMenu } from "@/components/export-button";
import { FullDocumentProgress, type ProgressView } from "@/components/full-document-progress";
import { ArrowLeftIcon, BookmarkIcon, ClockIcon, FileTextIcon, PencilIcon } from "@/components/icons";
import { OutputDocument, ReferenceList } from "@/components/output-document";
import { RecentExports } from "@/components/recent-exports";
import { ReportChapters } from "@/components/report-chapters";
import { Badge, buttonClass } from "@/components/ui";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { outlineUnits } from "@/lib/corrections/outline";
import { correctionsHref } from "@/lib/corrections/types";
import { getPlanConfig } from "@/lib/billing/config";
import { previewActions } from "@/lib/billing/gate";
import { exportFormatState, versionHistoryState } from "@/lib/billing/locks";
import { CitationExportButton } from "@/components/citation-export-button";
import { VersionHistory, type VersionRow } from "@/components/version-history";
import { VERSIONS_COPY } from "@/lib/copy/versions";
import { relativeDay } from "@/lib/format";
import { getVersion, listVersions, VERSION_LIMIT, versionReason } from "@/lib/versions/history";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { OUTPUT_COPY } from "@/lib/copy";
import { EXPORT_COPY } from "@/lib/copy/export";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { db } from "@/lib/db";
import { listExports, loadReferencePapers } from "@/lib/export/queries";
import { appearanceOrder } from "@/lib/export/html";
import { citationStyleFor, styleReferences } from "@/lib/export/references";
import { frontContentOf } from "@/lib/full-document/print";
import { getDocumentView, planOf } from "@/lib/full-document/runner";
import { documentNounFor, isChapteredWorkType } from "@/lib/full-document/types";
import type { StoredReference, StoredValidation } from "@/lib/generation/types";
import { chapterVersions } from "@/lib/it-report/rewrite";
import { requireUser } from "@/lib/session";
import { screenLayout } from "@/lib/templates/layout";
import { figureViews } from "@/lib/figures/service";
import { resolveProjectLayout } from "@/lib/templates/project-layout";
import { isUploadKind, type UploadKind } from "@/lib/uploads/kinds";

const P = FULL_DOCUMENT_COPY.progress;
const V = FULL_DOCUMENT_COPY.view;

/** Chapter files: Word, PDF and text on every plan with uploads; spreadsheets and images on Pro as well. */
const CHAPTER_KINDS: UploadKind[] = ["docx", "pdf", "txt"];
const PRO_CHAPTER_KINDS: UploadKind[] = ["xlsx", "csv", "image"];

export const metadata: Metadata = { title: P.metaTitle };

type Params = { params: Promise<{ id: string; docId: string }>; searchParams?: Promise<{ version?: string | string[] }> };

export default async function FullDocumentPage({ params, searchParams }: Params) {
  const { id: projectId, docId } = await params;
  const versionParam = (await searchParams)?.version;
  const viewingId = typeof versionParam === "string" ? versionParam : null;
  const user = await requireUser();
  const [view, plan] = await Promise.all([getDocumentView(user.id, docId), getPlanConfig(user.plan)]);
  if (!view || view.projectId !== projectId) notFound();

  const doc = await db.fullDocument.findUniqueOrThrow({
    where: { id: docId },
    select: {
      workType: true,
      templateSnapshot: true,
      setup: true,
      segments: { where: { key: { in: ["prelims", "abstract"] } }, select: { key: true, rawContent: true } },
      project: { select: { id: true, projectType: true, formatCache: true, citationStyle: true, schoolFormat: true } },
    },
  });
  const chaptered = isChapteredWorkType(doc.workType);
  const labels = Object.fromEntries(
    planOf(doc).map((s) => [s.key, s.role === "chapter" ? FULL_DOCUMENT_COPY.chapterName(s.number ?? 0, s.title, chaptered) : s.title]),
  );
  const uploadKinds = plan.uploadKinds.filter(isUploadKind).filter((k) => CHAPTER_KINDS.includes(k) || (plan.id === "pro" && PRO_CHAPTER_KINDS.includes(k)));
  const initial: ProgressView = {
    id: view.id,
    projectId: view.projectId,
    status: view.status,
    error: view.error,
    higherDegree: view.higherDegree,
    coinsCharged: view.coinsCharged,
    price: view.price,
    preview: view.preview,
    remainingPrice: view.remainingPrice,
    outputId: view.outputId,
    segments: view.segments.map((s) => ({
      ...s,
      label: labels[s.key] ?? s.title,
      content: s.status === "awaiting_approval" ? s.content : null,
      references: s.status === "awaiting_approval" ? s.references : [],
    })),
  };

  const output = view.outputId
    ? await db.generation.findFirst({ where: { id: view.outputId, userId: user.id }, select: { id: true, content: true, references: true, validation: true } })
    : null;
  const style = citationStyleFor({ ...doc.project, projectType: doc.workType });
  const storedRefs = (output?.references as { entries?: StoredReference[]; ownChapters?: string[]; notes?: string[]; checklist?: CheckItem[] } | null) ?? null;
  const entries = storedRefs?.entries ?? [];
  const refs = output ? (style === "harvard" ? entries : styleReferences(entries, await loadReferencePapers(entries), style, appearanceOrder(output.content ?? ""))) : [];
  const cited = refs.filter((r) => r.cited);
  const exportLock = exportFormatState(plan, "pdf", user.planStatus);
  const lapsedMessage = plan.canExport && user.planStatus === "lapsed" ? EXPORT_COPY.lapsed : undefined;
  const [versions, prices, exports, { layout }] = output
    ? await Promise.all([
        chapterVersions(user.id, output.id),
        previewActions(user.id, ["rewrite"]),
        exportLock === "open" ? listExports(user.id, output.id) : Promise.resolve([]),
        resolveProjectLayout({ kind: "full-document", project: doc.project, citationStyle: style, read: false }),
      ])
    : [[], null, [], { layout: null }];
  const front = frontContentOf(doc.segments);
  const historyLocked = versionHistoryState(plan) !== "open" || user.planStatus === "lapsed";
  const correctable = Boolean(
    output?.content && view.status === "complete" && outlineUnits(output.content, { ownChapters: storedRefs?.ownChapters }).some((u) => !u.locked),
  );
  const showHistory = Boolean(output?.content && (chaptered || correctable) && view.status !== "preview");
  const [kept, viewing] =
    output && showHistory && !historyLocked
      ? await Promise.all([listVersions(user.id, output.id), viewingId ? getVersion(user.id, output.id, viewingId) : null])
      : [[], null];
  const stamp = (d: Date) => `${relativeDay(d)}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  const versionRows: VersionRow[] = kept.map((v) => ({
    id: v.id,
    reason: v.reason,
    chapter: v.section?.startsWith("chapter-") ? `Chapter ${v.section.slice(8).split("-")[0]}` : null,
    when: stamp(v.createdAt),
    words: v.words,
  }));
  const screen = layout ? screenLayout(layout) : undefined;
  const figures = output?.content?.includes("[[figure:") ? await figureViews(user.id, projectId) : undefined;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <Link
        href={`/projects/${projectId}`}
        title={view.projectTitle}
        className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]"
      >
        <ArrowLeftIcon className="size-4" />
        {OUTPUT_COPY.backToProject}
      </Link>

      <header className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-4 rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{FULL_DOCUMENT_COPY.listTitle(documentNounFor(view.action))}</h1>
            {view.higherDegree && <Badge tone="accent">{FULL_DOCUMENT_COPY.higherDegree}</Badge>}
          </div>
        </div>
        {output?.content && (
          <div className="flex flex-col items-end gap-1.5">
            <DownloadMenu
              outputId={output.id}
              projectId={projectId}
              pdf={exportLock}
              docx={exportFormatState(plan, "docx", user.planStatus)}
              projectStyle={style}
              lockedMessage={lapsedMessage}
              docxUpgradeMessage={UPGRADE_COPY.friction.docx}
            />
            {correctable && (
              <Link href={correctionsHref(projectId, output.id)} className={buttonClass("secondary", "md", "gap-2")}>
                <PencilIcon className="size-4" />
                {CORRECTIONS_COPY.button}
              </Link>
            )}
            {lapsedMessage && <p className="max-w-56 text-right text-xs leading-relaxed text-muted">{lapsedMessage}</p>}
          </div>
        )}
      </header>
      {output?.content && exports.length > 0 && (
        <div className="mt-4">
          <RecentExports exports={exports} />
        </div>
      )}

      <div className="mt-6">
        <FullDocumentProgress
          initial={initial}
          uploadKinds={uploadKinds}
          labels={labels}
          canContinue={!plan.documentPreview && plan.documentKinds.includes(view.higherDegree ? "full-higher-degree" : "full-document")}
        />
      </div>

      {output?.content && view.status === "complete" && (output.validation as StoredValidation | null)?.quality && (
        <QualityPanel quality={(output.validation as StoredValidation).quality!} outputId={output.id} />
      )}

      {output?.content && view.status === "complete" && (storedRefs?.checklist?.length || storedRefs?.notes?.length) ? (
        <GenerationChecklist checklist={storedRefs.checklist ?? []} notes={storedRefs.notes ?? []} />
      ) : null}

      {output?.content && prices && (
        <div className="mt-8 space-y-6">
          <section aria-labelledby="document-text" className="rounded-2xl border border-line bg-surface shadow-soft">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3 sm:px-8">
              <FileTextIcon className="size-4 text-accent" />
              <h2 id="document-text" className="text-xs font-semibold uppercase tracking-wide text-accent-ink">
                {OUTPUT_COPY.documentLabel}
              </h2>
              <p className="w-full text-xs leading-relaxed text-muted">{OUTPUT_COPY.documentNotice}</p>
            </div>
            <article className="space-y-8 px-5 py-6 sm:px-8">
              <FrontPages front={front} />
              {chaptered ? (
                <ReportChapters
                  markdown={output.content}
                  references={refs}
                  projectId={projectId}
                  outputId={output.id}
                  versions={versions}
                  rewritePrice={prices.rewrite}
                  plan={plan.id}
                  layout={screen}
                  lockedChapters={storedRefs?.ownChapters ?? []}
                  rewrites={view.status !== "preview"}
                  figures={figures}
                />
              ) : (
                <OutputDocument markdown={output.content} references={refs} layout={screen} figures={figures} />
              )}
            </article>
            <p className="border-t border-line px-5 py-3 text-xs text-faint sm:px-8">{OUTPUT_COPY.disclosure}</p>
          </section>

          {showHistory && (
            <VersionHistory
              projectId={projectId}
              outputId={output.id}
              basePath={`/projects/${projectId}/documents/${docId}`}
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
                  {VERSIONS_COPY.reasons[versionReason(viewing.reason)]} · {stamp(viewing.createdAt)}
                </h2>
              </div>
              <article className="px-5 py-6 sm:px-8">
                <OutputDocument markdown={viewing.content} references={refs} layout={screen} figures={figures} />
              </article>
            </section>
          )}

          {cited.length > 0 && (
            <section aria-labelledby="sources" className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-8">
              <div className="flex flex-wrap items-center gap-2">
                <BookmarkIcon className="size-4 text-oa" />
                <h2 id="sources" className="text-xs font-semibold uppercase tracking-wide text-oa">
                  {OUTPUT_COPY.sourcesLabel}
                </h2>
                {cited.some((r) => r.basis !== "upload") && (
                  <div className="ml-auto">
                    <CitationExportButton projectId={projectId} outputId={output.id} state={exportFormatState(plan, "citations", user.planStatus)} />
                  </div>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted">{IT_REPORT_COPY.sourcesNotice}</p>
              <h3 className="mt-5 text-lg font-bold tracking-tight text-ink">{OUTPUT_COPY.referencesHeading}</h3>
              <div className="mt-3">
                <ReferenceList references={cited} projectId={projectId} />
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function FrontPages({ front }: { front: ReturnType<typeof frontContentOf> }) {
  const pages = [
    front.dedication ? { title: V.dedication, text: front.dedication } : null,
    front.acknowledgement ? { title: V.acknowledgements, text: front.acknowledgement } : null,
    front.abstract ? { title: V.abstract, text: front.abstract, keywords: front.keywords } : null,
  ].filter((p): p is { title: string; text: string; keywords?: string[] } => p !== null);
  if (!pages.length) return null;
  return (
    <div className="space-y-6 border-b border-line pb-8">
      {pages.map((p) => (
        <section key={p.title}>
          <h2 className="text-center text-lg font-bold uppercase tracking-wide text-ink">{p.title}</h2>
          <div className="mt-3 space-y-3 text-[0.9375rem] leading-7 text-ink">
            {p.text.split(/\n\s*\n/).map((para, i) => (
              <p key={i} className="whitespace-pre-line">
                {para}
              </p>
            ))}
            {p.keywords?.length ? (
              <p>
                <strong>{V.keywords}</strong> {p.keywords.join(", ")}
              </p>
            ) : null}
          </div>
        </section>
      ))}
    </div>
  );
}
