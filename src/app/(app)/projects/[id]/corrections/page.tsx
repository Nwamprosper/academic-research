import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, FileTextIcon } from "@/components/icons";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { correctableOutputs } from "@/lib/corrections/service";
import { db } from "@/lib/db";
import { relativeDay } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: CORRECTIONS_COPY.chooser.title };

type Params = { params: Promise<{ id: string }> };

const C = CORRECTIONS_COPY.chooser;

export default async function CorrectionsChooserPage({ params }: Params) {
  const { id: projectId } = await params;
  const user = await requireUser();
  const project = await db.project.findFirst({ where: { id: projectId, userId: user.id }, select: { id: true, title: true } });
  if (!project) notFound();
  const outputs = await correctableOutputs(user.id, projectId);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <Link
        href={`/projects/${projectId}`}
        title={project.title}
        className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted shadow-sm transition-all hover:border-line-strong hover:text-ink active:scale-[0.98]"
      >
        <ArrowLeftIcon className="size-4" />
        {C.back}
      </Link>
      <header className="mt-5 rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{C.title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{outputs.length ? C.intro : C.empty}</p>
      </header>
      {outputs.length > 0 && (
        <ul className="mt-4 space-y-2">
          {outputs.map((o) => (
            <li key={o.id}>
              <Link
                href={o.href}
                className="group flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 shadow-sm transition-colors hover:border-line-strong"
              >
                <FileTextIcon className="size-5 shrink-0 text-faint group-hover:text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink group-hover:text-accent">{o.title}</span>
                  <span className="block text-xs text-faint">
                    {relativeDay(o.createdAt)}, {o.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent group-hover:bg-accent group-hover:text-on-accent">
                  {C.open}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
