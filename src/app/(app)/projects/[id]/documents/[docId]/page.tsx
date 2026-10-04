import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExportButton } from "@/components/export-button";
import { FullDocumentProgress, type ProgressView } from "@/components/full-document-progress";
import { ArrowLeftIcon, BookmarkIcon, FileTextIcon } from "@/components/icons";
import { OutputDocument, ReferenceList } from "@/components/output-document";
import { RecentExports } from "@/components/recent-exports";
import { ReportChapters } from "@/components/report-chapters";
import { Badge } from "@/components/ui";
import { getPlanConfig } from "@/lib/billing/config";
import { previewActions } from "@/lib/billing/gate";
import { exportState } from "@/lib/billing/locks";
import { OUTPUT_COPY } from "@/lib/copy";
import { EXPORT_COPY } from "@/lib/copy/export";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { db } from "@/lib/db";
import { listExports, loadReferencePapers } from "@/lib/export/queries";
import { citationStyleOf, styleReferences } from "@/lib/export/references";
import { frontContentOf } from "@/lib/full-document/print";
import { getDocumentView, planOf } from "@/lib/full-document/runner";
import { documentNounFor, isChapteredWorkType } from "@/lib/full-document/types";
import type { StoredReference } from "@/lib/generation/types";
import { chapterVersions } from "@/lib/it-report/rewrite";
import { requireUser } from "@/lib/session";
import { screenLayout } from "@/lib/templates/layout";
import { resolveProjectLayout } from "@/lib/templates/project-layout";
import { isUploadKind, type UploadKind } from "@/lib/uploads/kinds";

const P = FULL_DOCUMENT_COPY.progress;
const V = FULL_DOCUMENT_COPY.view;

/** Chapter files: Word, PDF and text on every plan with uploads; spreadsheets and images on Pro as well. */
const CHAPTER_KINDS: UploadKind[] = ["docx", "pdf", "txt"];
const PRO_CHAPTER_KINDS: UploadKind[] = ["xlsx", "csv", "image"];

export const metadata: Metadata = { title: P.metaTitle };

type Params = { params: Promise<{ id: string; docId: string }> };

export default async function FullDocumentPage({ params }: Params) {
  const { id: projectId, docId } = await params;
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
      project: { select: { id: true, projectType: true, formatCache: true, citationStyle: true } },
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
    outputId: view.outputId,
    segments: view.segments.map((s) => ({
      ...s,
      label: labels[s.key] ?? s.title,
      content: s.status === "awaiting_approval" ? s.content : null,
      references: s.status === "awaiting_approval" ? s.references : [],
    })),
  };

  const output = view.outputId
    ? await db.generation.findFirst({ where: { id: view.outputId, userId: user.id }, select: { id: true, content: true, references: true } })
    : null;
  const style = citationStyleOf(doc.project.citationStyle);
  const storedRefs = (output?.references as { entries?: StoredReference[]; ownChapters?: string[] } | null) ?? null;
  const entries = storedRefs?.entries ?? [];
  const refs = output ? (style === "harvard" ? entries : styleReferences(entries, await loadReferencePapers(entries), style)) : [];
  const cited = refs.filter((r) => r.cited);
  const exportLock = exportState(plan, user.planStatus);
  const [versions, prices, exports, { layout }] = output
    ? await Promise.all([
        chapterVersions(user.id, output.id),
        previewActions(user.id, ["rewrite"]),
        exportLock === "open" ? listExports(user.id, output.id) : Promise.resolve([]),
        resolveProjectLayout({ kind: "full-document", project: doc.project, citationStyle: style, read: false }),
      ])
    : [[], null, [], { layout: null }];
  const front = frontContentOf(doc.segments);
  const screen = layout ? screenLayout(layout) : undefined;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <Link href={`/projects/${projectId}`} className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink">
        <ArrowLeftIcon className="size-4" />
        <span className="truncate">{view.projectTitle}</span>
      </Link>

      <header className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{FULL_DOCUMENT_COPY.listTitle(documentNounFor(view.action))}</h1>
            {view.higherDegree && <Badge tone="accent">{FULL_DOCUMENT_COPY.higherDegree}</Badge>}
          </div>
        </div>
        {output?.content && (
          <ExportButton
            outputId={output.id}
            projectId={projectId}
            state={exportLock}
            projectStyle={style}
            lockedMessage={plan.canExport && user.planStatus === "lapsed" ? EXPORT_COPY.lapsed : undefined}
          />
        )}
      </header>
      {output?.content && exports.length > 0 && (
        <div className="mt-4">
          <RecentExports exports={exports} />
        </div>
      )}

      <div className="mt-6">
        <FullDocumentProgress initial={initial} uploadKinds={uploadKinds} labels={labels} />
      </div>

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
                />
              ) : (
                <OutputDocument markdown={output.content} references={refs} layout={screen} />
              )}
            </article>
            <p className="border-t border-line px-5 py-3 text-xs text-faint sm:px-8">{OUTPUT_COPY.disclosure}</p>
          </section>

          {cited.length > 0 && (
            <section aria-labelledby="sources" className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-8">
              <div className="flex items-center gap-2">
                <BookmarkIcon className="size-4 text-oa" />
                <h2 id="sources" className="text-xs font-semibold uppercase tracking-wide text-oa">
                  {OUTPUT_COPY.sourcesLabel}
                </h2>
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
