"use client";

import Link from "next/link";
import { useState } from "react";
import { PICKS_COPY } from "@/lib/copy";
import { LOADING_COPY } from "@/lib/copy/loading";
import { CheckIcon, ExternalIcon } from "./icons";
import { Loader } from "./loader";
import { AccessBadge } from "./paper-meta";
import { cx } from "./ui";
import type { PaperItem } from "./project-workspace";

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
  const meta = [shortAuthors(paper.authors), paper.year, paper.venue].filter(Boolean).join(" · ");

  return (
    <article
      className={cx(
        "flex gap-3 rounded-2xl border-2 p-4 transition-colors sm:gap-4",
        picked ? "border-accent/70 bg-accent-soft/60" : "border-line bg-surface hover:border-line-strong",
      )}
    >
      <div className="pt-0.5">
        <PickCheckbox picked={picked} saving={saving} onClick={onTogglePick} label={paper.title} />
      </div>
      <div className="min-w-0 flex-1">
        <Link href={href} className="text-[0.9375rem] font-semibold leading-snug text-ink transition-colors hover:text-accent">
          {paper.title}
        </Link>
        {meta && <p className="mt-1 line-clamp-1 text-[0.8125rem] text-muted">{meta}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <AccessBadge isOpenAccess={paper.isOpenAccess} oaPdfUrl={paper.oaPdfUrl} />
          {paper.missingFields && paper.missingFields.length > 0 && (
            <span
              title={`Reference details missing: ${paper.missingFields.join(", ")}`}
              className="inline-flex items-center rounded-full border border-line px-2 py-0.5 font-semibold text-muted"
            >
              Incomplete details
            </span>
          )}
          {paper.oaPdfUrl && (
            <a
              href={paper.oaPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 font-semibold text-accent-ink hover:border-accent/50"
            >
              {PICKS_COPY.openPdf} <ExternalIcon className="size-3" />
            </a>
          )}
          {paper.abstract && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="rounded-full px-2 py-0.5 font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink"
            >
              {expanded ? PICKS_COPY.hideAbstract : PICKS_COPY.showAbstract}
            </button>
          )}
        </div>
        {expanded && paper.abstract && <p className="animate-fade-up mt-3 text-sm leading-relaxed text-muted">{paper.abstract}</p>}
      </div>
    </article>
  );
}

/** "Atif, Lovell, Rahman" â†’ at most three surnames-or-names, then "et al.". */
function shortAuthors(authors: string): string {
  const names = authors.split(", ").filter(Boolean);
  return names.length > 3 ? `${names.slice(0, 3).join(", ")} et al.` : names.join(", ");
}

/** Round checkbox that adds the paper to (or removes it from) the selection. */
function PickCheckbox({ picked, saving = false, onClick, label }: { picked: boolean; saving?: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      onClick={onClick}
      disabled={saving}
      aria-busy={saving}
      aria-checked={picked}
      aria-label={`${PICKS_COPY.select}: ${label}`}
      title={picked ? PICKS_COPY.remove : PICKS_COPY.add}
      className={cx(
        "grid size-7 shrink-0 place-items-center rounded-full border-2 transition-all active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:cursor-wait motion-reduce:active:scale-100",
        picked ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface hover:border-accent",
      )}
    >
      {saving ? (
        <Loader label={picked ? LOADING_COPY.addingPaper : LOADING_COPY.removingPaper} className="text-[0.75rem]" />
      ) : picked ? (
        <CheckIcon className="size-4" strokeWidth={2.6} />
      ) : null}
    </button>
  );
}
