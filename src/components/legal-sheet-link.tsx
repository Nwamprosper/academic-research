"use client";

import { useEffect, useRef, useState } from "react";
import { ArticleBody } from "@/components/help/article-body";
import { XIcon } from "@/components/icons";
import { LEGAL_COPY } from "@/lib/copy/legal";

type Doc = { title: string; version: string; summary: string; body: string };

/** A link that opens the Terms or the Privacy Policy in a side sheet without leaving the form. */
export function LegalSheetLink({ type, children }: { type: "terms" | "privacy"; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open || doc) return;
    let cancelled = false;
    fetch(`/api/legal/${type}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: Doc) => !cancelled && setDoc(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open, doc, type]);

  return (
    <>
      <a
        href={`/${type}`}
        onClick={(e) => {
          e.preventDefault();
          setOpen(true);
          dialog.current?.showModal();
        }}
        className="font-semibold text-accent-ink underline underline-offset-2"
      >
        {children}
      </a>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-lg bg-surface p-0 text-ink shadow-xl backdrop:bg-overlay sm:rounded-l-2xl"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <p className="text-sm font-semibold text-ink">{doc?.title ?? LEGAL_COPY.titles[type]}</p>
            <button type="button" onClick={() => dialog.current?.close()} aria-label={LEGAL_COPY.signup.close} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-sunken">
              <XIcon className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {doc ? (
              <>
                <p className="text-xs text-muted">
                  {LEGAL_COPY.review} · {doc.version}
                </p>
                <div className="mt-3 rounded-xl bg-sunken px-4 py-3">
                  <p className="text-xs font-bold text-ink">{LEGAL_COPY.summaryTitle}</p>
                  <p className="mt-1 text-sm text-ink">{doc.summary}</p>
                </div>
                <ArticleBody markdown={doc.body} />
              </>
            ) : (
              <p className="text-sm text-muted">{failed ? LEGAL_COPY.unavailable : "…"}</p>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
