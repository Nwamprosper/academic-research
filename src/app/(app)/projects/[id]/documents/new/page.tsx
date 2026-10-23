import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FullDocumentSetup } from "@/components/full-document-setup";
import { ArrowLeftIcon } from "@/components/icons";
import { Badge } from "@/components/ui";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { setupView } from "@/lib/full-document/setup-view";
import { requireUser } from "@/lib/session";

const S = FULL_DOCUMENT_COPY.setup;

export const metadata: Metadata = { title: S.metaTitle };

export default async function FullDocumentSetupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const user = await requireUser();
  const view = await setupView(user.id, projectId);
  if (!view) notFound();
  if ("redirect" in view) redirect(view.redirect);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <Link href={`/projects/${projectId}`} className="inline-flex max-w-full items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink">
        <ArrowLeftIcon className="size-4" />
        <span className="truncate">{view.projectTitle}</span>
      </Link>
      <header className="mt-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{S.title(view.noun)}</h1>
          {view.higherDegree && <Badge tone="accent">{FULL_DOCUMENT_COPY.higherDegree}</Badge>}
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{S.lead}</p>
      </header>
      <div className="mt-6">
        <FullDocumentSetup view={view} />
      </div>
    </div>
  );
}
