import type { ActionPrice } from "@/lib/billing/types";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { relativeDay } from "@/lib/format";
import type { StoredReference } from "@/lib/generation/types";
import type { ScreenLayout } from "@/lib/templates/layout";
import { splitChapters } from "@/lib/it-report/report";
import type { ChapterVersion } from "@/lib/it-report/rewrite";
import { ChapterRewrite } from "./chapter-rewrite";
import { OutputDocument, type ScreenFigure } from "./output-document";

const C = IT_REPORT_COPY.chapters;

/** A chaptered report: each "## Chapter" section with its rewrite action and earlier versions. */
export function ReportChapters({
  markdown,
  references,
  projectId,
  outputId,
  versions,
  rewritePrice,
  plan,
  layout,
  lockedChapters = [],
  rewrites = true,
  figures,
}: {
  layout?: ScreenLayout;
  figures?: ScreenFigure[];
  /** Chapter ids that offer no rewrite (a full document's uploaded chapters). */
  lockedChapters?: string[];
  /** False: no chapter offers a rewrite (a Free-plan preview). */
  rewrites?: boolean;
  markdown: string;
  references: StoredReference[];
  projectId: string;
  outputId: string;
  versions: ChapterVersion[];
  rewritePrice: ActionPrice;
  plan: string;
}) {
  const { preamble, chapters } = splitChapters(markdown);
  if (!chapters.length) return <OutputDocument markdown={markdown} references={references} layout={layout} figures={figures} />;
  return (
    <div className="space-y-8">
      {preamble && <OutputDocument markdown={preamble} references={references} layout={layout} figures={figures} whole={markdown} />}
      {chapters.map((chapter) => {
        const earlier = versions.filter((v) => v.section === chapter.id);
        return (
          <section key={chapter.id} id={chapter.id} aria-label={chapter.title} className="scroll-mt-24">
            <OutputDocument markdown={chapter.text} references={references} layout={layout} figures={figures} whole={markdown} />
            {rewrites && chapter.number != null && !lockedChapters.includes(chapter.id) && (
              <ChapterRewrite
                projectId={projectId}
                outputId={outputId}
                chapterId={chapter.id}
                title={chapter.title}
                price={rewritePrice}
                plan={plan}
              />
            )}
            {earlier.length > 0 && (
              <details className="group mt-3 rounded-xl bg-sunken/60 px-3 py-2">
                <summary className="cursor-pointer list-none text-xs font-semibold text-muted hover:text-ink">
                  {C.previousVersions(earlier.length)}
                </summary>
                <ol className="mt-3 space-y-4">
                  {earlier.map((v) => (
                    <li key={v.id} className="rounded-xl bg-surface px-4 py-3 ring-1 ring-line">
                      <p className="text-[0.6875rem] font-medium text-faint">
                        {C.versionLabel(
                          `${relativeDay(v.createdAt)}, ${v.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`,
                        )}
                        {v.instructions && (
                          <span className="block whitespace-pre-line break-words">
                            {C.instructionsUsed} {v.instructions}
                          </span>
                        )}
                      </p>
                      <div className="mt-2 opacity-90">
                        <OutputDocument markdown={v.previous} references={references} layout={layout} figures={figures} />
                      </div>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}
