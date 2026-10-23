import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CorrectionsScreen } from "@/components/corrections-screen";
import { ArrowLeftIcon } from "@/components/icons";
import { getPlanConfig } from "@/lib/billing/config";
import { exportFormatState } from "@/lib/billing/locks";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { EXPORT_COPY } from "@/lib/copy/export";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { mapIsStale, pageCount } from "@/lib/corrections/page-map";
import { canReadPhotos } from "@/lib/corrections/read";
import { documentPageHref, isFail, latestRound, loadTarget, sectionChoices } from "@/lib/corrections/service";
import { db } from "@/lib/db";
import { loadReferencePapers } from "@/lib/export/queries";
import { citationStyleOf, styleReferences } from "@/lib/export/references";
import type { StoredReference } from "@/lib/generation/types";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: CORRECTIONS_COPY.screen.title };

type Params = { params: Promise<{ id: string; outputId: string }> };

const BACK =
  "inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]";

/** The document's references in the project's style, so "What changed" shows citations as the document does. */
async function referencesFor(stored: unknown, citationStyle: string | null): Promise<StoredReference[]> {
  const entries = (stored as { entries?: StoredReference[] } | null)?.entries ?? [];
  const style = citationStyleOf(citationStyle);
  return style === "harvard" ? entries : styleReferences(entries, await loadReferencePapers(entries), style);
}

export default async function CorrectionsPage({ params }: Params) {
  const { id: projectId, outputId } = await params;
  const user = await requireUser();
  const output = await db.generation.findFirst({
    where: { id: outputId, projectId, userId: user.id },
    select: { id: true, task: true, project: { select: { citationStyle: true } } },
  });
  if (!output) notFound();
  const [target, plan, photos, round, documentHref] = await Promise.all([
    loadTarget(user.id, outputId, projectId),
    getPlanConfig(user.plan),
    canReadPhotos(user.id),
    latestRound(user.id, outputId),
    documentPageHref(user.id, projectId, outputId, output.task),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <Link href={documentHref} className={BACK}>
        <ArrowLeftIcon className="size-4" />
        {CORRECTIONS_COPY.screen.back}
      </Link>
      {isFail(target) ? (
        <div className="mt-5 rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6">
          <h1 className="text-2xl font-bold tracking-tight text-ink">{CORRECTIONS_COPY.screen.title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">{target.message}</p>
        </div>
      ) : (
        <CorrectionsScreen
          projectId={projectId}
          outputId={outputId}
          documentHref={documentHref}
          sections={sectionChoices(target)}
          pages={target.pageMap ? pageCount(target.pageMap) : 0}
          staleMap={Boolean(target.pageMap && mapIsStale(target.pageMap, target.content))}
          photos={photos}
          initialRound={round && round.status === "running" ? round : null}
          download={{
            pdf: exportFormatState(plan, "pdf", user.planStatus),
            docx: exportFormatState(plan, "docx", user.planStatus),
            projectStyle: citationStyleOf(output.project.citationStyle),
            lockedMessage: plan.canExport && user.planStatus === "lapsed" ? EXPORT_COPY.lapsed : undefined,
            docxUpgradeMessage: UPGRADE_COPY.friction.docx,
          }}
          keepsVersions={plan.versionHistory && user.planStatus !== "lapsed"}
          references={await referencesFor(target.references, output.project.citationStyle)}
        />
      )}
    </div>
  );
}
