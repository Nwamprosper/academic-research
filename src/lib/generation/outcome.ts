import { OUTPUT_COPY } from "@/lib/copy";
import type { StoredValidation } from "./types";

/**
 * How a finished run is saved and billed. A run that was cut off at the length limit, or whose citations did
 * not verify, is saved as "flagged" and not charged; only "complete" work is paid for.
 */
export function finishRun(validation: StoredValidation, input: { truncated: boolean; retractedDropped: number }) {
  const warnings = [
    ...(validation.warnings ?? []),
    ...(input.retractedDropped ? [OUTPUT_COPY.retractedDropped(input.retractedDropped)] : []),
    ...(input.truncated ? [OUTPUT_COPY.truncated] : []),
  ];
  const final: StoredValidation = { ...validation, ...(warnings.length ? { warnings } : {}), ...(input.truncated ? { ok: false } : {}) };
  const status = final.ok ? ("complete" as const) : ("flagged" as const);
  return { validation: final, status, charge: status === "complete" };
}
