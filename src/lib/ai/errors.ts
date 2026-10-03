export type AIProvider = "anthropic" | "openai";

/** Base class so callers can `instanceof AIError` and map every AI failure to one UI state. */
export class AIError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }
}

/** A key or model id is missing. Thrown when an AI call is made, never at import time. */
export class AIConfigError extends AIError {
  readonly envVar: string;

  constructor(envVar: string, message?: string) {
    super("ai_config", message ?? `${envVar} is not set. Add it to the server environment to enable AI features.`);
    this.envVar = envVar;
  }
}

/** The provider rejected or failed the request (HTTP error, network error, timeout). */
export class AIProviderError extends AIError {
  readonly provider: AIProvider;
  readonly status: number | null;
  readonly retryable: boolean;

  constructor(
    provider: AIProvider,
    message: string,
    opts: { status?: number | null; retryable?: boolean; cause?: unknown } = {},
  ) {
    super("ai_provider", message, { cause: opts.cause });
    this.provider = provider;
    this.status = opts.status ?? null;
    this.retryable = opts.retryable ?? false;
  }
}

/** The model answered, but the output is unusable (truncated, refused, or failed schema validation). */
export class AIOutputError extends AIError {
  readonly reason: "truncated" | "refused" | "invalid_json" | "schema_mismatch" | "empty";
  /** Validation issues only; never contains prompt text. */
  readonly issues: string[];

  constructor(reason: AIOutputError["reason"], message: string, issues: string[] = []) {
    super("ai_output", message);
    this.reason = reason;
    this.issues = issues;
  }
}

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504, 529]);

export function isRetryableStatus(status: number | null | undefined): boolean {
  return status != null && RETRYABLE_STATUS.has(status);
}

/** Wraps an SDK error without leaking request bodies or headers (which may hold keys). */
export function toProviderError(provider: AIProvider, error: unknown): AIError {
  if (error instanceof AIError) return error;
  const status =
    typeof error === "object" && error !== null && "status" in error && typeof error.status === "number"
      ? error.status
      : null;
  const name = error instanceof Error ? error.name : "UnknownError";
  const aborted = name === "AbortError" || name === "APIUserAbortError";
  const message = aborted
    ? `${provider} request was cancelled`
    : status
      ? `${provider} request failed with status ${status}`
      : `${provider} request failed (${name})`;
  return new AIProviderError(provider, message, {
    status,
    retryable: !aborted && (status === null || isRetryableStatus(status)),
    cause: error,
  });
}
