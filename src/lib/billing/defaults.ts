/**
 * The single source of default prices, limits and coin costs. `src/lib/billing/config.ts` seeds
 * these into `PlanConfig`, `PackageConfig`, `PricingConfig` and `ActionCost` and reads the database rows
 * afterwards, so production values are changed in the database (or on the admin page), not here.
 * Features never hard-code a price or limit.
 */

/**
 * Feature tiers. "paid" is any package, activated group seat or running monthly plan: every paid account
 * has the same features, and coins are the only limit.
 */
export const PLAN_IDS = ["free", "paid"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/**
 * "full-document": a whole project, proposal, paper or general document written in segments;
 * "full-higher-degree": a whole Masters dissertation or PhD thesis.
 */
export const DOCUMENT_KINDS = ["lit-review", "background", "it-report", "presentation", "full-document", "full-higher-degree", "results"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** Export formats a tier may include: PDF, Word (.docx) and the reference list as BibTeX / RIS. */
export const EXPORT_FORMATS = ["pdf", "docx", "citations"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export type PlanDefaults = {
  id: PlanId;
  /** Free tier: coins granted once on signup. */
  freeWallet: number | null;
  /** Free tier: most slides in a presentation (null = no cap). */
  slideCap: number | null;
  documentKinds: DocumentKind[];
  /**
   * Full documents and IT reports are written as a preview only: the preliminary pages and the first
   * chapter; the remaining chapters stay locked until the account has a paid package.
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
  /** Exports carry a visible "Free version" mark on every page. */
  exportWatermark: boolean;
  /** Earlier versions of an output are kept when it is rewritten (the last `VERSION_LIMIT`). */
  versionHistory: boolean;
  freeDocumentShort: boolean;
};

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** Earlier versions kept per output on tiers with version history. */
export const VERSION_LIMIT = 10;

export const PLAN_DEFAULTS: Record<PlanId, PlanDefaults> = {
  free: {
    id: "free",
    // Enough for one Chapter One preview of any free document (an undergraduate project's is about 1,028).
    freeWallet: 1050,
    slideCap: 5,
    documentKinds: ["lit-review", "background", "it-report", "presentation", "full-document"],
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
  paid: {
    id: "paid",
    freeWallet: null,
    slideCap: null,
    documentKinds: ["lit-review", "background", "it-report", "presentation", "full-document", "full-higher-degree", "results"],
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

/** Plan values replaced by a later default (moved by the non-reset seed only while unedited). */
export const SUPERSEDED_PLAN_VALUES: Partial<Record<PlanId, Partial<Record<keyof PlanDefaults, unknown[]>>>> = {
  free: { freeWallet: [60, 150] },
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
  "results-analysis",
  "discussion",
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

/**
 * Coins per action at the spec's rate (about NGN 1 of API cost per coin). Placeholders: replace them with
 * measured costs from `CoinLedger.apiCostUsd` (`npm run billing:calibrate`). Change action costs, never
 * package prices. Research, saving papers, reading uploads without a model and exports cost nothing.
 */
export const ACTION_COST_DEFAULTS: Record<ActionId, number> = {
  brief: 15,
  search: 0,
  "save-paper": 0,
  "process-pdf": 0,
  "read-image": 15,
  "process-file": 0,
  "lit-review": 480,
  "lit-review-short": 280,
  background: 360,
  // Full SIWES / IT report.
  "it-report": 1800,
  // Free preview: Chapter One only, about 30 % of the full report.
  "it-report-preview": 540,
  presentation: 400,
  rewrite: 40,
  // One corrected section; charged only when the section is rewritten.
  correction: 30,
  qa: 40,
  "summary-basic": 25,
  "summary-detailed": 40,
  "summary-academic": 40,
  "export-pdf": 0,
  "export-docx": 0,
  "export-citations": 0,
  // Whole documents, held up front and charged per segment (src/lib/billing/full-document.ts).
  "full-project": 4000,
  "full-proposal": 1500,
  // Seminar papers, journal and conference papers.
  "full-paper": 2500,
  "full-document": 2000,
  "full-dissertation": 6000,
  "full-thesis": 9000,
  // Interpretation of computed results (Opus, about 15k tokens in and 3k out: about USD 0.12). The
  // statistics themselves are computed in code and cost nothing.
  "results-analysis": 200,
  // Discussion of findings (Opus with the picked papers' passages, about 25k tokens in and 4k out: about USD 0.18).
  discussion: 300,
};

/** Earlier defaults per action, moved to the current default by the non-reset seed only while unedited. */
export const SUPERSEDED_ACTION_COSTS: Partial<Record<ActionId, number[]>> = {
  // The monthly-plan rates, before the package rate of about NGN 1 of API cost per coin.
  brief: [2],
  "process-pdf": [1],
  "read-image": [2],
  "process-file": [1],
  "lit-review": [60],
  "lit-review-short": [35],
  background: [45],
  "it-report": [35],
  "it-report-preview": [11],
  presentation: [25],
  rewrite: [5],
  correction: [3],
  qa: [5],
  "summary-basic": [2, 3],
  "summary-detailed": [5],
  "summary-academic": [5],
  "full-project": [180],
  "full-proposal": [90],
  "full-paper": [70],
  "full-document": [120],
  "full-dissertation": [350],
  "full-thesis": [500],
};

/** Document actions and the document kind each one needs. */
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
  "results-analysis": "results",
  discussion: "results",
};

/** Document kinds added to a tier after its row was first seeded (appended by the non-reset seed). */
export const ADDED_DOCUMENT_KINDS: Partial<Record<PlanId, DocumentKind[]>> = {
  free: ["presentation"],
  paid: ["results"],
};

/** Upload kinds added to a tier after its row was first seeded. */
export const ADDED_UPLOAD_KINDS: Partial<Record<PlanId, string[]>> = {};

/** Free tier: one of these, once (the short literature review or the background of the study). */
export const FREE_ONE_DOCUMENT_KINDS: readonly DocumentKind[] = ["lit-review", "background"];

// ---------------------------------------------------------------------------------------------------
// Packages, monthly plans and top-ups

export const PACKAGE_IDS = ["siwes", "seminar", "project"] as const;
export type PackageId = (typeof PACKAGE_IDS)[number];
export const SUBSCRIPTION_IDS = ["intl_student", "intl_pro"] as const;
export type SubscriptionPlanId = (typeof SUBSCRIPTION_IDS)[number];

export type PackageKind = "package" | "subscription" | "topup";
export type Currency = "NGN" | "USD";

export type PackageDefaults = {
  id: string;
  kind: PackageKind;
  currency: Currency;
  /** Kobo or cents, before VAT. */
  priceMinor: number;
  coins: number;
  /** Packages: the actions that make up the main deliverable (the finish-line reserve). */
  mainActions: ActionId[];
  sort: number;
};

/** NGN 1,000 = 500 coins: package coins are NGN 2 of price per coin. */
export const PACKAGE_DEFAULTS: PackageDefaults[] = [
  { id: "siwes", kind: "package", currency: "NGN", priceMinor: 500_000, coins: 3_500, mainActions: ["it-report", "presentation"], sort: 1 },
  { id: "seminar", kind: "package", currency: "NGN", priceMinor: 700_000, coins: 5_000, mainActions: ["full-paper", "presentation"], sort: 2 },
  { id: "project", kind: "package", currency: "NGN", priceMinor: 1_000_000, coins: 7_500, mainActions: ["full-project", "presentation"], sort: 3 },
  { id: "intl_student", kind: "subscription", currency: "USD", priceMinor: 1_000, coins: 5_000, mainActions: [], sort: 10 },
  { id: "intl_pro", kind: "subscription", currency: "NGN", priceMinor: 1_000_000, coins: 8_000, mainActions: [], sort: 11 },
  { id: "topup_ngn_1000", kind: "topup", currency: "NGN", priceMinor: 100_000, coins: 500, mainActions: [], sort: 20 },
  { id: "topup_ngn_2000", kind: "topup", currency: "NGN", priceMinor: 200_000, coins: 1_000, mainActions: [], sort: 21 },
  { id: "topup_ngn_5000", kind: "topup", currency: "NGN", priceMinor: 500_000, coins: 2_600, mainActions: [], sort: 22 },
  { id: "topup_usd_2", kind: "topup", currency: "USD", priceMinor: 200, coins: 1_000, mainActions: [], sort: 30 },
];

export function isPackageId(value: unknown): value is PackageId {
  return typeof value === "string" && (PACKAGE_IDS as readonly string[]).includes(value);
}

export function isSubscriptionPlanId(value: unknown): value is SubscriptionPlanId {
  return typeof value === "string" && (SUBSCRIPTION_IDS as readonly string[]).includes(value);
}

/** Pricing rules (stored as `PricingConfig` key / value rows, editable on the admin page). */
export type PricingRules = {
  /** Packages bought together in one checkout (2 or more). */
  bundleDiscountPct: number;
  /** Group seat price as a share of the individual price. */
  groupSeatPct: number;
  groupMinMembers: number;
  groupMaxMembers: number;
  groupWindowHours: number;
  /** Open groups one user may have at once, and new groups per 7 days. */
  groupOpenLimit: number;
  groupWeeklyLimit: number;
  /** VAT added on top at checkout. */
  vatRate: number;
  /** Whether VAT is also added to USD plans and top-ups. */
  vatOnUsd: boolean;
  /** Low-coin reminders, in percent of the cycle's coins (largest first). */
  reminderThresholds: number[];
  /** Referral commission on individual package purchases, and the refund window before it is credited. */
  referralPct: number;
  refundWindowDays: number;
  /** Minimum cash withdrawal in kobo (500000 = NGN 5,000). */
  payoutMinimumKobo: number;
  /** Only referral commission can be withdrawn; goodwill and refund credit stay spendable on the platform. */
  payoutReferralOnly: boolean;
  /** Coins expire after this many months without a spend or purchase; a warning goes 30 days before. */
  inactivityMonths: number;
  /** For converting logged API costs into coins (about NGN 1 of cost per coin). */
  ngnPerUsd: number;
  /** Seat ID entry: wrong attempts before the lock, and the lock length. */
  seatMaxAttempts: number;
  seatLockMinutes: number;
  /** Signed-in devices allowed at once. */
  maxDevices: number;
  /** Control Room: hosting cost per month (naira), spread per day in margin figures. */
  hostingMonthlyNgn: number;
  /** Gross margin below this percentage shows a warning and raises an alert. */
  marginTargetPct: number;
  /** Processor fees used in margin estimates. */
  feePaystackPct: number;
  feePaystackFlatKobo: number;
  feePaystackCapKobo: number;
  feeFlutterwaveLocalPct: number;
  feeFlutterwaveIntlPct: number;
  /** API spend caps in USD (null = off); alert at 80%, `apiCapAction` at 100%. */
  apiDailyCapUsd: number | null;
  apiMonthlyCapUsd: number | null;
  /** "pause_free" | "cheaper_model" | "pause_all" */
  apiCapAction: string;
  /** Goodwill coins one admin action may grant without a second confirmation. */
  goodwillLimitCoins: number;
  /** Groups: seats sharing one device that hold a group automatically; risk score thresholds. */
  groupSharedDeviceHold: number;
  groupRiskMedium: number;
  groupRiskHigh: number;
  /** Support chat: assistant messages per day for an account and for a signed-out visitor. */
  chatDailyUser: number;
  chatDailyVisitor: number;
  /** Months chat transcripts are kept before they are anonymised. */
  chatRetentionMonths: number;
  /** First-response targets in hours (payments, everything else). */
  supportSlaPaymentHours: number;
  supportSlaOtherHours: number;
};

export const PRICING_DEFAULTS: PricingRules = {
  bundleDiscountPct: 15,
  groupSeatPct: 80,
  groupMinMembers: 3,
  groupMaxMembers: 10,
  groupWindowHours: 48,
  groupOpenLimit: 1,
  groupWeeklyLimit: 3,
  vatRate: 0.075,
  vatOnUsd: false,
  reminderThresholds: [50, 30],
  referralPct: 15,
  refundWindowDays: 7,
  payoutMinimumKobo: 500_000,
  payoutReferralOnly: true,
  inactivityMonths: 18,
  ngnPerUsd: 1600,
  seatMaxAttempts: 5,
  seatLockMinutes: 30,
  maxDevices: 2,
  hostingMonthlyNgn: 40_000,
  marginTargetPct: 50,
  feePaystackPct: 1.5,
  feePaystackFlatKobo: 10_000,
  feePaystackCapKobo: 200_000,
  feeFlutterwaveLocalPct: 1.4,
  feeFlutterwaveIntlPct: 3.8,
  apiDailyCapUsd: null,
  apiMonthlyCapUsd: null,
  apiCapAction: "pause_free",
  goodwillLimitCoins: 500,
  groupSharedDeviceHold: 3,
  groupRiskMedium: 3,
  groupRiskHigh: 6,
  chatDailyUser: 40,
  chatDailyVisitor: 10,
  chatRetentionMonths: 12,
  supportSlaPaymentHours: 4,
  supportSlaOtherHours: 24,
};

/** Daily windows (statistics, monthly upload counts) use this time zone (WAT, UTC+1, no daylight saving). */
export const DAILY_RESET_TIMEZONE = "Africa/Lagos";

/** One coin is worth about this much API budget in USD (NGN 1 at `ngnPerUsd`), for cost estimates. */
export const COIN_USD = 1 / PRICING_DEFAULTS.ngnPerUsd;

export type ModelPrice = { inputPerMTok: number; outputPerMTok: number; cacheReadFactor: number; cacheWriteFactor: number };

/**
 * USD per million tokens by model tier. VERIFY BEFORE LAUNCH against the providers' current price
 * lists; these are planning assumptions only and feed cost estimates, never what users pay.
 * Cache reads/writes are priced as a factor of the input price.
 */
export const MODEL_PRICES_USD_PER_MTOK: Record<"opus" | "sonnet" | "haiku" | "openai-embedding", ModelPrice> = {
  opus: { inputPerMTok: 4, outputPerMTok: 20, cacheReadFactor: 0.05, cacheWriteFactor: 1.25 },
  sonnet: { inputPerMTok: 2, outputPerMTok: 10, cacheReadFactor: 0.1, cacheWriteFactor: 1.25 },
  haiku: { inputPerMTok: 1, outputPerMTok: 5, cacheReadFactor: 0.1, cacheWriteFactor: 1.25 },
  // Optional (only when OPENAI_API_KEY is set). Placeholder: verify before use.
  "openai-embedding": { inputPerMTok: 0.02, outputPerMTok: 0, cacheReadFactor: 1, cacheWriteFactor: 1 },
};
