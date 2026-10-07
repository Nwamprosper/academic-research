"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LegalSheetLink } from "@/components/legal-sheet-link";
import { Button } from "@/components/ui";
import { acceptLegalAction } from "@/lib/actions/legal";
import { logoutAction } from "@/lib/actions/auth";
import { LEGAL_COPY } from "@/lib/copy/legal";

const G = LEGAL_COPY.gate;

export type PendingDoc = { type: "terms" | "privacy"; version: string; summary: string };

/** Full-screen gate until the signed-in user accepts the active Terms and Privacy versions. */
export function AcceptanceGate({ pending, reaccept }: { pending: PendingDoc[]; reaccept: boolean }) {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState(false);
  const [pendingAccept, startAccept] = useTransition();
  const [leaving, setLeaving] = useState(false);

  function accept() {
    setError(false);
    startAccept(async () => {
      const result = await acceptLegalAction();
      if (result.ok) router.refresh();
      else setError(true);
    });
  }

  async function decline() {
    setLeaving(true);
    try {
      await logoutAction();
    } catch (e) {
      console.error(e);
    }
    window.location.replace("/login");
  }

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-canvas/95 px-4 py-8 backdrop-blur" role="dialog" aria-modal="true" aria-labelledby="gate-title">
      <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-pop">
        <h1 id="gate-title" className="text-xl font-bold tracking-tight text-ink">
          {reaccept ? G.titleUpdated : G.titleNew}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{reaccept ? G.bodyUpdated : G.bodyNew}</p>
        <ul className="mt-4 space-y-3">
          {pending.map((doc) => (
            <li key={doc.type} className="rounded-xl border border-line bg-sunken px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">
                  {LEGAL_COPY.titles[doc.type]} <span className="font-normal text-muted">{doc.version}</span>
                </p>
                <LegalSheetLink type={doc.type}>{G.read}</LegalSheetLink>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">{doc.summary}</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-faint">{LEGAL_COPY.review}</p>
        <label className="mt-4 flex items-start gap-2.5 text-sm text-ink">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" />
          <span>{G.accept}</span>
        </label>
        {error && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {G.failed}
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Button type="button" onClick={accept} disabled={!checked || pendingAccept || leaving} className="sm:flex-1">
            {G.continue}
          </Button>
          <Button type="button" variant="secondary" onClick={decline} disabled={leaving || pendingAccept}>
            {G.decline}
          </Button>
        </div>
      </div>
    </div>
  );
}
