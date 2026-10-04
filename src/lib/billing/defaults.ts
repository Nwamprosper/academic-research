/**
 * The single source of default prices, limits and coin costs. `src/lib/billing/config.ts` seeds
 * these into `PlanConfig` / `ActionCost` and reads the database rows afterwards, so production
 * values are changed in the database, not here. Features never hard-code a price or limit.
 */

export const PLAN_IDS = ["free", "student", "pro"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/**
 * "full-document": a whole project, proposal, paper or general document written in segments;
 * "full-higher-degree": a whole Masters dissertation or PhD thesis.
 */
export const DOCUMENT_KINDS = ["lit-review", "background", "it-report", "presentation", "full-document", "full-higher-degree"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export type PlanDefaults = {
  id: PlanId;
  priceKobo: number;
  currency: "NGN";
  dailyCap: number | null;
  monthlyPool: number | null;
  freeWallet: number | null;
  /** Null = unlimited. */
  topicLimit: number | null;
  documentKinds: DocumentKind[];
  uploadKinds: string[];
  pdfPerMonth: number;
  imagesPerMonth: number;
  filesPerMonth: number;
  maxFileBytes: number;
  maxImageBytes: number;
  maxPdfPages: number;
  storageQuotaBytes: bigint;
  canExport: boolean;
  freeDocumentShort: boolean;
};

const MB = 1024 * 1024;
const GB = 1024 * MB;

export const PLAN_DEFAULTS: Record<PlanId, PlanDefaults> = {
  free: {
    id: "free",
    priceKobo: 0,
    currency: "NGN",
    dailyCap: null,
    monthlyPool: null,
    freeWallet: 60,
    topicLimit: 1,
    documentKinds: ["lit-review", "background"],
    uploadKinds: [],
    pdfPerMonth: 0,
    imagesPerMonth: 0,
    filesPerMonth: 0,
    maxFileBytes: 0,
    maxImageBytes: 0,
    maxPdfPages: 0,
    storageQuotaBytes: BigInt(0),
    canExport: false,
    freeDocumentShort: true,
  },
  student: {
    id: "student",
    priceKobo: 750_000,
    currency: "NGN",
    dailyCap: 80,
    monthlyPool: 500,
    freeWallet: null,
    topicLimit: 5,
    documentKinds: ["lit-review", "background", "it-report", "presentation", "full-document"],
    uploadKinds: ["pdf", "image", "docx"],
    pdfPerMonth: 15,
    imagesPerMonth: 20,
    filesPerMonth: 15,
    maxFileBytes: 25 * MB,
    maxImageBytes: 10 * MB,
    maxPdfPages: 120,
    storageQuotaBytes: BigInt(500 * MB),
    canExport: true,
    freeDocumentShort: false,
  },
  pro: {
    id: "pro",
    priceKobo: 2_250_000,
    currency: "NGN",
    dailyCap: 250,
    monthlyPool: 1500,
    freeWallet: null,
    topicLimit: null,
    documentKinds: ["lit-review", "background", "it-report", "presentation", "full-document", "full-higher-degree"],
    uploadKinds: ["pdf", "image", "docx", "pptx", "txt", "md", "csv", "xlsx"],
    pdfPerMonth: 60,
    imagesPerMonth: 100,
    filesPerMonth: 60,
    maxFileBytes: 50 * MB,
    maxImageBytes: 10 * MB,
    maxPdfPages: 200,
    storageQuotaBytes: BigInt(3 * GB),
    canExport: true,
    freeDocumentShort: false,
  },
};

export const ACTION_IDS = [
  "brief",
  "search",
  "save-paper",
  "process-pdf",
  "read-image",
  "process-file",
  "lit-review",
  "lit-review-short",
  "background",
  "it-report",
  "presentation",
  "rewrite",
  "qa",
  "summary-basic",
  "summary-detailed",
  "summary-academic",
  "export-pdf",
  "full-project",
  "full-proposal",
  "full-paper",
  "full-document",
  "full-dissertation",
  "full-thesis",
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

/** Starting values; re-measure from CoinTransaction.apiCostUsd after two weeks of real use. */
export const ACTION_COST_DEFAULTS: Record<ActionId, number> = {
  brief: 2,
  search: 0,
  "save-paper": 0,
  "process-pdf": 1,
  "read-image": 2,
  "process-file": 1,
  "lit-review": 60,
  "lit-review-short": 35,
  background: 45,
  "it-report": 35,
  presentation: 25,
  rewrite: 5,
  qa: 5,
  "summary-basic": 3,
  "summary-detailed": 5,
  "summary-academic": 5,
  "export-pdf": 0,
  // Whole documents, held up front and charged per segment (src/lib/billing/full-document.ts).
  "full-project": 180,
  "full-proposal": 90,
  "full-paper": 70,
  "full-document": 120,
  "full-dissertation": 350,
  "full-thesis": 500,
};

/**
 * Earlier defaults per action. The non-reset seed moves a row to the current default only while it
 * still holds one of these values, so costs edited in the database are never overwritten.
 */
export const SUPERSEDED_ACTION_COSTS: Partial<Record<ActionId, number[]>> = {
  // Basic summaries moved from a low-cost OpenAI model to Sonnet (about 3k in / 600 out, ~2.4 coins).
  "summary-basic": [2],
};

/** Document actions and the plan document kind each one needs. */
export const DOCUMENT_ACTIONS: Partial<Record<ActionId, DocumentKind>> = {
  "lit-review": "lit-review",
  "lit-review-short": "lit-review",
  background: "background",
  "it-report": "it-report",
  presentation: "presentation",
  "full-project": "full-document",
  "full-proposal": "full-document",
  "full-paper": "full-document",
  "full-document": "full-document",
  "full-dissertation": "full-higher-degree",
  "full-thesis": "full-higher-degree",
};

/**
 * Document kinds added to a plan after its row was first seeded. The non-reset seed appends any that are
 * missing from the stored row, so other edits to `documentKinds` are kept.
 */
export const ADDED_DOCUMENT_KINDS: Partial<Record<PlanId, DocumentKind[]>> = {
  student: ["presentation", "full-document"],
  pro: ["presentation", "full-document", "full-higher-degree"],
};

/** Upload kinds added to a plan after its row was first seeded; appended by the non-reset seed like document kinds. */
export const ADDED_UPLOAD_KINDS: Partial<Record<PlanId, string[]>> = {
  student: ["docx"],
};

/** Value-added tax added at checkout (Nigeria). */
export const VAT_RATE = 0.075;

/** One coin is worth this much API budget in USD. */
export const COIN_USD = 0.005;

/** Daily coins refill at midnight in this time zone (WAT, UTC+1, no daylight saving). */
export const DAILY_RESET_TIMEZONE = "Africa/Lagos";

export type ModelPrice = { inputPerMTok: number; outputPerMTok: number; cacheReadFactor: number; cacheWriteFactor: number };

/**
 * USD per million tokens by model tier. VERIFY BEFORE LAUNCH against the providers' current price
 * lists; these are planning assumptions only and feed cost estimates, never what users pay.
 * Cache reads/writes are priced as a factor of the input price.
 */
export const MODEL_PRICES_USD_PER_MTOK: Record<"opus" | "sonnet" | "openai-embedding", ModelPrice> = {
  opus: { inputPerMTok: 5, outputPerMTok: 25, cacheReadFactor: 0.1, cacheWriteFactor: 1.25 },
  sonnet: { inputPerMTok: 2, outputPerMTok: 10, cacheReadFactor: 0.1, cacheWriteFactor: 1.25 },
  // Optional (only when OPENAI_API_KEY is set). Placeholder: verify before use.
  "openai-embedding": { inputPerMTok: 0.02, outputPerMTok: 0, cacheReadFactor: 1, cacheWriteFactor: 1 },
};
