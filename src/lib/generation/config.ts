import "server-only";
import { AIConfigError, AIError, AIOutputError, AIProviderError } from "@/lib/ai/errors";
import { API_KEY_ENV, hasApiKey, resolveRoute, type GenerationTask } from "@/lib/ai/models";
import { GateError } from "@/lib/billing/errors";
import { OUTPUT_COPY } from "@/lib/copy";
import type { OutputKind, SummaryFormat } from "./types";

export function taskFor(kind: OutputKind, format: SummaryFormat = "basic"): GenerationTask {
  if (kind === "summary") return `paper-summary-${format}`;
  if (kind === "results") return "results-interpretation";
  return kind;
}

export { outputKindOf as kindOfTask } from "./types";

/**
 * Drafting needs only the routed provider's key. Retrieval works without embeddings (full-text search),
 * so the embedding key is never required. Returns the missing key without touching the network.
 */
export function missingConfig(task: GenerationTask): AIConfigError | null {
  const { provider } = resolveRoute(task);
  return hasApiKey(provider) ? null : new AIConfigError(API_KEY_ENV[provider]);
}

/** Thrown for request problems the user can fix; the message is safe to show. */
export class GenerationInputError extends Error {}

/** Maps any failure to formal copy. Provider messages, prompts and keys never reach the client. */
export function publicErrorMessage(error: unknown): string {
  if (error instanceof GenerationInputError) return error.message;
  if (error instanceof GateError) return error.message;
  if (error instanceof AIConfigError) return OUTPUT_COPY.errors.notConfigured;
  if (error instanceof AIProviderError) {
    if (error.status === 401 || error.status === 403) return OUTPUT_COPY.errors.notConfigured;
    if (error.status === 429 || error.retryable) return OUTPUT_COPY.errors.busy;
    return OUTPUT_COPY.errors.failed;
  }
  if (error instanceof AIOutputError) {
    if (error.reason === "truncated") return OUTPUT_COPY.errors.truncated;
    if (error.reason === "refused") return OUTPUT_COPY.errors.refused;
    return OUTPUT_COPY.errors.failed;
  }
  if (error instanceof AIError) return OUTPUT_COPY.errors.failed;
  return OUTPUT_COPY.errors.failed;
}
