"use client";

import Link from "next/link";
import { useState } from "react";
import { PICKS_COPY } from "@/lib/copy";
import { LOADING_COPY } from "@/lib/copy/loading";
import { CheckIcon, ExternalIcon, PlusIcon } from "./icons";
import { Loader } from "./loader";
import { AccessBadge } from "./paper-meta";
import { cx } from "./ui";
import type { PaperItem } from "./project-workspace";

const PREVIEW_CHARS = 260;

export function PickButton({
  picked,
  saving = false,
  onClick,
  label,
}: {
  picked: boolean;
  saving?: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={saving}
      aria-busy={saving}
      aria-pressed={picked}
      aria-label={`${picked ? PICKS_COPY.remove : PICKS_COPY.add}: ${label}`}
      title={picked ? PICKS_COPY.remove : PICKS_COPY.add}
      className={cx(
        "grid size-9 shrink-0 place-items-center rounded-full transition-all active:scale-90 disabled:cursor-wait",
        picked
          ? "bg-accent text-white shadow-sm hover:bg-accent-hover"
          : "border border-line-strong bg-surface text-muted hover:border-accent hover:text-accent",
      )}
    >
      {saving ? (
        <Loader label={picked ? LOADING_COPY.addingPaper : LOADING_COPY.removingPaper} className="text-[0.8125rem]" />
      ) : picked ? (
        <CheckIcon className="size-4" strokeWidth={2.4} />
      ) : (
        <PlusIcon className="size-4" strokeWidth={2.2} />
      )}
    </button>
  );
}

export function PaperCard({
  paper,
  href,
  picked,
  saving,
  onTogglePick,
}: {
  paper: PaperItem;
  href: string;
  picked: boolean;
  saving?: boolean;
  onTogglePick: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = (paper.abstract?.length ?? 0) > PREVIEW_CHARS;
  const meta = [paper.year, paper.venue].filter(Boolean).join(" · ");

  return (
    <article className="flex gap-4 py-6">
      <div className="min-w-0 flex-1">
        <Link href={href} className="text-[0.9375rem] font-semibold leading-snug text-ink transition-colors hover:text-accent">
          {paper.title}
        </Link>
        <p className="mt-1.5 line-clamp-1 text-[0.8125rem] text-muted">{paper.authors}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-faint">
          {meta && <span className="line-clamp-1">{meta}</span>}
          <AccessBadge isOpenAccess={paper.isOpenAccess} oaPdfUrl={paper.oaPdfUrl} />
          {paper.oaPdfUrl && (
            <a
              href={paper.oaPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-accent-ink hover:underline"
            >
              PDF <ExternalIcon className="size-3" />
            </a>
          )}
        </div>

        {paper.abstract ? (
          <div className="mt-3">
            <p className={cx("text-sm leading-relaxed text-muted", !expanded && "line-clamp-3")}>{paper.abstract}</p>
            {long && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                className="mt-1 text-xs font-semibold text-ink/70 hover:text-ink"
              >
                {expanded ? "Show less" : "Show more"}
              </button>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm italic text-faint">The source did not provide an abstract.</p>
        )}
      </div>

      <div className="pt-0.5">
        <PickButton picked={picked} saving={saving} onClick={onTogglePick} label={paper.title} />
      </div>
    </article>
  );
}
