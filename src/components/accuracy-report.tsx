"use client";

import { useState } from "react";
import { reportAccuracyProblemAction } from "@/lib/actions/feedback";
import { QUALITY_COPY } from "@/lib/copy/quality";
import { Button, Textarea } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const R = QUALITY_COPY.report;

/** "Report an accuracy problem": opens a priority support ticket about this output. */
export function AccuracyReport({ outputId }: { outputId?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sent" | "failed">("idle");
  const [pending, startTransition] = useSafeTransition();

  if (state === "sent") {
    return (
      <p role="status" className="text-xs text-ink">
        {R.sent}
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-medium text-accent underline">
        {QUALITY_COPY.panel.report}
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <label htmlFor="accuracy-report" className="block text-xs text-muted">
        {R.label}
      </label>
      <Textarea id="accuracy-report" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
      <Button
        type="button"
        size="sm"
        disabled={pending || !text.trim()}
        onClick={() =>
          startTransition(
            async () => setState((await reportAccuracyProblemAction({ comment: text, outputId })).ok ? "sent" : "failed"),
            () => setState("failed"),
          )
        }
      >
        {R.send}
      </Button>
      {state === "failed" && (
        <p role="alert" className="text-xs text-danger">
          {R.failed}
        </p>
      )}
    </div>
  );
}
