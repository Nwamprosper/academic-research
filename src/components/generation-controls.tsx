"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelGenerationAction, resumeGenerationAction } from "@/lib/actions/generations";
import { OUTPUT_COPY } from "@/lib/copy";
import { buttonClass } from "./ui";

/** Cancel while an output is being written; Resume (with the reason) once it is paused or cancelled. */
export function GenerationControls({ outputId, mode }: { outputId: string; mode: "running" | "paused" | "cancelled" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: typeof cancelGenerationAction) =>
    start(async () => {
      const result = await action(outputId);
      if (!result.ok) setError(result.message);
      else router.refresh();
    });
  return (
    <div className="mt-3 space-y-2">
      {mode !== "running" && (
        <p role="status" className="rounded-xl bg-paywall-bg px-4 py-2.5 text-sm text-paywall">
          {mode === "paused" ? OUTPUT_COPY.paused : OUTPUT_COPY.cancelled}
        </p>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(mode === "running" ? cancelGenerationAction : resumeGenerationAction)}
        className={buttonClass(mode === "running" ? "secondary" : "primary", "sm")}
      >
        {mode === "running" ? OUTPUT_COPY.cancel : OUTPUT_COPY.resume}
      </button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
