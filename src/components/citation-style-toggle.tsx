"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { setCitationStyleAction } from "@/lib/actions/citation-style";
import type { CitationStyleId } from "@/lib/ai/citations";
import { OUTPUT_COPY } from "@/lib/copy";
import { ERROR_COPY } from "@/lib/copy/loading";
import { Loader } from "./loader";
import { cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const STYLES: CitationStyleId[] = ["apa", "harvard", "mla", "chicago", "vancouver", "ieee"];

/** "Reference style: APA / Harvard" on the output page; saved per project, then citations re-render. */
export function CitationStyleToggle({ projectId, style }: { projectId: string; style: CitationStyleId }) {
  const router = useRouter();
  const labelId = useId();
  const [current, setCurrent] = useState(style);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  function choose(next: CitationStyleId) {
    if (next === current || pending) return;
    const previous = current;
    setCurrent(next);
    setError(null);
    startTransition(async () => {
      const result = await setCitationStyleAction(projectId, next);
      if (!result.ok) {
        setCurrent(previous);
        setError(result.message);
        return;
      }
      router.refresh();
    }, () => {
      setCurrent(previous);
      setError(ERROR_COPY.action);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span id={labelId} className="text-xs font-medium text-muted">
        {OUTPUT_COPY.styleLabel}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} aria-busy={pending || undefined} className="inline-flex rounded-lg bg-sunken p-0.5">
        {STYLES.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={current === s}
            onClick={() => choose(s)}
            className={cx(
              "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
              current === s ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
            )}
          >
            {OUTPUT_COPY.styles[s]}
          </button>
        ))}
      </div>
      {pending && <Loader label={OUTPUT_COPY.styleLabel} className="text-xs text-accent" />}
      {error && (
        <p role="alert" className="w-full text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
