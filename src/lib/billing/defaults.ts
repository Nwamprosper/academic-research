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

/** Export formats a plan may include: PDF, Word (.docx) and the reference list as BibTeX / RIS. */
export const EXPORT_FORMATS = ["pdf", "docx", "citations"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export type PlanDefaults = {
  id: PlanId;
  priceKobo: number;
  /** Price of a semester pass (`SEMESTER_MONTHS` months), shown on the plans page; 0 = none. */
  semesterPriceKobo: number;
  currency: "NGN";
  dailyCap: number | null;
  monthlyPool: number | null;
  /** Free plan: coins granted once on signup. */
  freeWallet: number | null;
  /** Free plan: coins added every Monday (WAT) to an active, verified account, up to `freeBalanceCap`. */
  weeklyTopUp: number;
  /** Free plan: the weekly top-up never takes the balance above this, so coins cannot be saved up. */
  freeBalanceCap: number | null;
  /** Null = unlimited. */
  topicLimit: number | null;
  documentKinds: DocumentKind[];
  /**
   * Full documents and IT reports are written as a preview only: the preliminary pages and the first
   * chapter; the remaining chapters stay locked until the plan includes the full document.
   */
  documentPreview: boolean;
  uploadKinds: string[];
  pdfPerMonth: number;
  imagesPerMonth: number;
  filesPerMonth: number;
  maxFileBytes: number;
  maxImageBytes: number;
  maxPdfPages: number;
  storageQuotaBytes: bigint;
  canExport: boolean;
  exportFormats: ExportFormat[];
  /** Exported PDFs carry a light diagonal "Free plan" mark on every page. */
  exportWatermark: boolean;
  /** Earlier versions of an output are kept when it is rewritten (the last `VERSION_LIMIT`). */
  versionHistory: boolean;
  freeDocumentShort: boolean;
};

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** Length of a semester pass in months. */
export const SEMESTER_MONTHS = 6;

/** Earlier versions kept per output on plans with version history. */
export const VERSION_LIMIT = 10;

export const PLAN_DEFAULTS: Record<PlanId, PlanDefaults> = {
  free: {
    id: "free",
    priceKobo: 0,
    semesterPriceKobo: 0,
    currency: "NGN",
    dailyCap: null,
    monthlyPool: null,
    freeWallet: 60,
    weeklyTopUp: 15,
    freeBalanceCap: 100,
    topicLimit: 2,
    documentKinds: ["lit-review", "background", "it-report", "full-document"],
    documentPreview: true,
    uploadKinds: ["pdf"],
    pdfPerMonth: 1,
    imagesPerMonth: 0,
    filesPerMonth: 0,
    maxFileBytes: 5 * MB,
    maxImageBytes: 0,
    maxPdfPages: 40,
    storageQuotaBytes: BigInt(50 * MB),
    canExport: true,
    exportFormats: ["pdf"],
    exportWatermark: true,
    versionHistory: false,
    freeDocumentShort: true,
  },
  student: {
    id: "student",
    priceKobo: 750_000,
    // Six months for the price of about 4.8 (a 20% saving on paying monthly).
    semesterPriceKobo: 3_600_000,
    currency: "NGN",
    dailyCap: 80,
    monthlyPool: 500,
    freeWallet: null,
    weeklyTopUp: 0,
    freeBalanceCap: null,
    topicLimit: 5,
    documentKinds: ["lit-review", "background", "it-report", "presentation", "full-document"],
    documentPreview: false,
    uploadKinds: ["pdf", "image", "docx"],
    pdfPerMonth: 15,
    imagesPerMonth: 20,
    filesPerMonth: 15,
    maxFileBytes: 25 * MB,
    maxImageBytes: 10 * MB,
    maxPdfPages: 120,
    storageQuotaBytes: BigInt(500 * MB),
    canExport: true,
    exportFormats: ["pdf", "docx"],
    exportWatermark: false,
    versionHistory: false,
    freeDocumentShort: false,
  },
  pro: {
    id: "pro",
    priceKobo: 2_250_000,
    semesterPriceKobo: 10_800_000,
    currency: "NGN",
    dailyCap: 250,
    monthlyPool: 2000,
    freeWallet: null,
    weeklyTopUp: 0,
    freeBalanceCap: null,
    topicLimit: null,
    documentKinds: ["lit-review", "background", "it-report", "presentation", "full-document", "full-higher-degree"],
    documentPreview: false,
    uploadKinds: ["pdf", "image", "docx", "pptx", "txt", "md", "csv", "xlsx"],
    pdfPerMonth: 60,
    imagesPerMonth: 100,
    filesPerMonth: 60,
    maxFileBytes: 50 * MB,
    maxImageBytes: 10 * MB,
    maxPdfPages: 200,
    storageQuotaBytes: BigInt(3 * GB),
    canExport: true,
    exportFormats: ["pdf", "docx", "citations"],
    exportWatermark: false,
    versionHistory: true,
    freeDocumentShort: false,
  },
};

/**
 * Plan values replaced by a later default. The non-reset seed moves a field to the current default only
 * while the stored row still holds one of these values (or the column default a migration added), so
 * values edited in the database are kept.
 */
export const SUPERSEDED_PLAN_VALUES: Partial<Record<PlanId, Partial<Record<keyof PlanDefaults, unknown[]>>>> = {
  free: {
    topicLimit: [1],
    pdfPerMonth: [0],
    maxFileBytes: [0],
    maxPdfPages: [0],
    storageQuotaBytes: [BigInt(0)],
    canExport: [false],
    weeklyTopUp: [0],
    freeBalanceCap: [null],
    documentPreview: [false],
    exportFormats: [[]],
    exportWatermark: [false],
  },
  student: { semesterPriceKobo: [0], exportFormats: [[], ["pdf"]] },
  pro: { monthlyPool: [1500], semesterPriceKobo: [0], exportFormats: [[], ["pdf"]], versionHistory: [false] },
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
  "it-report-preview",
  "presentation",
  "rewrite",
  "correction",
  "qa",
  "summary-basic",
  "summary-detailed",
  "summary-academic",
  "export-pdf",
  "export-docx",
  "export-citations",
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
  // Free plan: Chapter One only, about 30 % of the full report.
  "it-report-preview": 11,
  presentation: 25,
  rewrite: 5,
  // One corrected section (photo reading included); charged only when the section is rewritten.
  correction: 3,
  qa: 5,
  "summary-basic": 3,
  "summary-detailed": 5,
  "summary-academic": 5,
  "export-pdf": 0,
  "export-docx": 0,
  "export-citations": 0,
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
  "it-report-preview": "it-report",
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
  free: ["it-report", "full-document"],
  student: ["presentation", "full-document"],
  pro: ["presentation", "full-document", "full-higher-degree"],
};

/** Upload kinds added to a plan after its row was first seeded; appended by the non-reset seed like document kinds. */
export const ADDED_UPLOAD_KINDS: Partial<Record<PlanId, string[]>> = {
  free: ["pdf"],
  student: ["docx"],
};

/** Free plan: one of these, once (the short literature review or the background of the study). */
export const FREE_ONE_DOCUMENT_KINDS: readonly DocumentKind[] = ["lit-review", "background"];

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
