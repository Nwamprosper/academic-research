import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, CheckIcon, FileTextIcon, AlertIcon, BookmarkIcon } from "@/components/icons";
import { OutputDocument, ReferenceList } from "@/components/output-document";
import { CopyButton, FailureCard, OutputStream, StillWriting } from "@/components/output-stream";
import { Badge } from "@/components/ui";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { relativeDay } from "@/lib/format";
import { outputKindOf, type OutputKind, type StoredReference, type StoredValidation } from "@/lib/generation/types";
import { getCurrentUser, requireUser } from "@/lib/session";

const ENDPOINT: Record<OutputKind, string> = {
  "lit-review": "literature-review",
  background: "background",
  summary: "summaries",
  qa: "questions",
};

/** A row stuck in "streaming" this long was interrupted (for example by a server restart). */
const STALE_MS = 15 * 60 * 1000;

function isStale(updatedAt: Date) {
  return Date.now() - updatedAt.getTime() > STALE_MS;
}

type Params = { params: Promise<{ id: string; outputId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const [{ id, outputId }, user] = await Promise.all([params, getCurrentUser()]);
  const output = user
    ? await db.generation.findFirst({ where: { id: outputId, projectId: id, userId: user.id }, select: { task: true } })
    : null;
  return { title: output ? OUTPUT_COPY.titles[outputKindOf(output.task)] : OUTPUT_COPY.metaTitle };
}

export default async function OutputPage({ params }: Params) {
  const { id: projectId, outputId } = await params;
  const user = await requireUser();
  const output = await db.generation.findFirst({
    where: { id: outputId, projectId, userId: user.id },
    include: { project: { select: { id: true, title: true } } },
  });
  if (!output) notFound();

  const kind = outputKindOf(output.task);
  const stale = isStale(output.updatedAt);
  const inProgress = output.status === "streaming" || output.status === "validating";
  const refs = (output.references as { entries?: StoredReference[] } | null)?.entries ?? [];
  const validation = output.validation as StoredValidation | null;
  const finished = (output.status === "complete" || output.status === "flagged") && output.content;
  const when = `${relativeDay(output.createdAt)}, ${output.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <Link
        href={`/projects/${projectId}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink"
      >
        <ArrowLeftIcon className="size-4" />
        <span className="truncate">{output.project.title}</span>
      </Link>

      <header className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {kind === "qa" && output.question ? output.question : OUTPUT_COPY.titles[kind]}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            {kind === "qa" && <span>{OUTPUT_COPY.titles.qa}</span>}
            {kind === "qa" && <span className="text-faint">·</span>}
            {output.format && <span>{OUTPUT_COPY.formatLabel[output.format]}</span>}
            {output.format && <span className="text-faint">·</span>}
            <span>{OUTPUT_COPY.papersUsed(output.inputPaperIds.length)}</span>
            <span className="text-faint">·</span>
            <span>{when}</span>
            {finished && (
              <Badge tone={output.status === "complete" ? "oa" : "paywall"}>{OUTPUT_COPY.status[output.status]}</Badge>
            )}
          </div>
        </div>
        {finished && <CopyButton content={output.content!} references={refs} />}
      </header>

      <div className="mt-6">
        {output.status === "pending" && (
          <OutputStream endpoint={`/api/projects/${projectId}/${ENDPOINT[kind]}`} outputId={output.id} projectId={projectId} />
        )}
        {inProgress && !stale && <StillWriting />}
        {(output.status === "failed" || (inProgress && stale) || ((output.status === "complete" || output.status === "flagged") && !output.content)) && (
          <FailureCard message={output.error ?? OUTPUT_COPY.errors.failed} projectId={projectId} />
        )}

        {finished && (
          <div className="space-y-6">
            <ValidationNotice validation={validation} status={output.status} />

            <section aria-labelledby="draft-text" className="rounded-2xl border border-line bg-surface shadow-soft">
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3 sm:px-8">
                <FileTextIcon className="size-4 text-accent" />
                <h2 id="draft-text" className="text-xs font-semibold uppercase tracking-wide text-accent-ink">
                  {OUTPUT_COPY.draftLabel}
                </h2>
                <p className="w-full text-xs leading-relaxed text-muted">{OUTPUT_COPY.draftNotice}</p>
              </div>
              <article className="px-5 py-6 sm:px-8">
                <OutputDocument markdown={output.content!} references={refs} />
              </article>
              <p className="border-t border-line px-5 py-3 text-xs text-faint sm:px-8">{OUTPUT_COPY.disclosure}</p>
            </section>

            {refs.length > 0 && (
              <section aria-labelledby="sources" className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-8">
                <div className="flex items-center gap-2">
                  <BookmarkIcon className="size-4 text-oa" />
                  <h2 id="sources" className="text-xs font-semibold uppercase tracking-wide text-oa">
                    {OUTPUT_COPY.sourcesLabel}
                  </h2>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{OUTPUT_COPY.sourcesNotice}</p>
                <h3 className="mt-5 text-lg font-bold tracking-tight text-ink">{OUTPUT_COPY.referencesHeading}</h3>
                <div className="mt-3">
                  <ReferenceList references={refs} projectId={projectId} />
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ValidationNotice({ validation, status }: { validation: StoredValidation | null; status: string }) {
  if (!validation) return null;
  const f = OUTPUT_COPY.flags;
  const flags = [
    validation.invalidRefs > 0 && f.invalid(validation.invalidRefs),
    status === "flagged" && validation.uncitedSentenceCount > 0 && f.uncited(validation.uncitedSentenceCount, validation.sentenceCount),
    validation.freeformCitations.length > 0 && f.freeform,
    validation.unknownDois.length > 0 && f.unknownDois,
    validation.papersWithoutText.length > 0 && f.noText(validation.papersWithoutText.length),
    validation.lowRelevance && f.lowRelevance,
    validation.regenerated && f.regenerated,
  ].filter((x): x is string => Boolean(x));

  if (status === "complete" && flags.length === 0) {
    return validation.validRefs + validation.repairedRefs > 0 ? (
      <p className="flex items-center gap-2 rounded-xl bg-oa-bg px-4 py-2.5 text-xs font-medium text-oa">
        <CheckIcon className="size-3.5" strokeWidth={2.4} />
        {OUTPUT_COPY.verified(validation.validRefs + validation.repairedRefs)}
      </p>
    ) : null;
  }
  return (
    <div role="note" className="rounded-2xl border border-paywall/30 bg-paywall-bg p-4">
      <div className="flex items-start gap-3">
        <AlertIcon className="mt-0.5 size-4.5 shrink-0 text-paywall" />
        <div>
          <p className="text-sm font-semibold text-paywall">{f.title}</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-relaxed text-ink marker:text-paywall">
            {flags.map((flag) => (
              <li key={flag}>{flag}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
