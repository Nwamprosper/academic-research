"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deleteFigureAction, organogramAction, type OrganogramView } from "@/lib/actions/figures";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";
import { Loader } from "./loader";
import { sendProjectFile } from "./project-files";
import { buttonClass } from "./ui";

const W = IT_REPORT_COPY.wizard;
const POLL_MS = 2000;
const ACCEPT = "image/png,image/jpeg,.png,.jpg,.jpeg";

/**
 * Optional upload of the company's organisational chart (JPG, JPEG or PNG) on the Company step. The image is
 * kept with the project, so it is still here after a reload; the report places it in the company profile
 * chapter with its caption. Nothing here is required.
 */
export function OrganogramUpload({ projectId, maxBytes }: { projectId: string; maxBytes: number }) {
  const [chart, setChart] = useState<OrganogramView | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => setChart(await organogramAction(projectId).catch(() => null)), [projectId]);
  useEffect(() => {
    void load();
  }, [load]);

  const processing = chart?.status === "processing" || busy;
  useEffect(() => {
    if (chart?.status !== "processing") return;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [chart?.status, load]);

  async function choose(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setMessage(null);
    if (!/\.(png|jpe?g)$/i.test(file.name) || !/^image\/(png|jpe?g)$/.test(file.type)) return setMessage(W.organogramBadType);
    if (maxBytes > 0 && file.size > maxBytes) return setMessage(W.organogramFailed);
    setBusy(true);
    const result = await sendProjectFile(projectId, file, { figure: { kind: "organogram" } });
    if (!result.ok) setMessage(result.message || W.organogramFailed);
    await load();
    setBusy(false);
  }

  async function remove() {
    if (!chart) return;
    setBusy(true);
    const result = await deleteFigureAction(chart.id);
    if (!result.ok) setMessage(result.message);
    await load();
    setBusy(false);
  }

  return (
    <div className="rounded-xl border border-line bg-sunken/40 p-4">
      <p className="text-sm font-semibold text-ink">{W.organogramTitle}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">{W.organogramHint}</p>
      {chart?.src && chart.status === "ready" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={chart.src} alt={W.organogramAlt} className="mt-3 max-h-64 w-auto max-w-full rounded-lg border border-line bg-white object-contain" />
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" id="wiz-organogram" disabled={processing} onChange={(e) => void choose(e.target.files?.[0])} />
        <label htmlFor="wiz-organogram" className={buttonClass("secondary", "md")} aria-disabled={processing || undefined}>
          {chart ? W.organogramReplace : W.organogramChoose}
        </label>
        {chart && (
          <button type="button" onClick={() => void remove()} disabled={processing} className={buttonClass("ghost", "md")}>
            {W.organogramRemove}
          </button>
        )}
        {processing && <Loader label={W.organogramUploading} showLabel />}
      </div>
      {(message || chart?.status === "failed") && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {message ?? chart?.error ?? W.organogramFailed}
        </p>
      )}
    </div>
  );
}
