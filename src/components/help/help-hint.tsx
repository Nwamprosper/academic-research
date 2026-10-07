"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { XIcon } from "@/components/icons";
import { cx } from "@/components/ui";
import { HELP_COPY } from "@/lib/copy/help";

type Article = { title: string; answer: string; steps: string[] };

/** A small "?" button that opens the matching help guide in a side sheet. */
export function HelpHint({ slug, label, className }: { slug: string; label?: string; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [article, setArticle] = useState<Article | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open || article) return;
    let cancelled = false;
    fetch(`/api/help/${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((a: Article) => !cancelled && setArticle(a))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open, article, slug]);

  function show() {
    setOpen(true);
    dialog.current?.showModal();
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-label={label ?? HELP_COPY.hint.open}
        title={label ?? HELP_COPY.hint.open}
        className={cx("inline-grid size-5 shrink-0 place-items-center rounded-full border border-line text-[0.6875rem] font-bold text-muted hover:border-accent hover:text-accent-ink", className)}
      >
        ?
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-md bg-surface p-0 text-ink shadow-xl backdrop:bg-overlay sm:rounded-l-2xl"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <p className="text-sm font-semibold text-muted">{HELP_COPY.title}</p>
            <button type="button" onClick={() => dialog.current?.close()} aria-label={HELP_COPY.hint.close} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-sunken">
              <XIcon className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {article ? (
              <>
                <h2 className="text-lg font-bold text-ink">{article.title}</h2>
                <p className="mt-2 rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-ink">{article.answer}</p>
                <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
                  {article.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="text-sm text-muted">{failed ? HELP_COPY.notFound : "…"}</p>
            )}
          </div>
          <div className="border-t border-line px-5 py-3">
            <Link href={`/help/guides/${slug}`} className="text-sm font-semibold text-accent-ink hover:underline">
              {HELP_COPY.hint.more}
            </Link>
          </div>
        </div>
      </dialog>
    </>
  );
}
