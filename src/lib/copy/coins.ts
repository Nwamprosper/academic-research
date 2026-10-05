import type { ReasonCode } from "@/lib/billing/types";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/** Coin meter, cost previews and permission messages. Neutral wording: "coins", never usage of a service. */
export const COINS_COPY = {
  meterLabel: "Coins",
  meterOpen: "Show coin details",
  pillLeft: (n: number) => `${n.toLocaleString("en-GB")} ${n === 1 ? "coin" : "coins"} left`,
  pillToday: (n: number) => `${n.toLocaleString("en-GB")} today`,
  pillLabel: "Coins left. See plans",
  today: "Today",
  thisMonth: "This month",
  coins: "Coins",
  remaining: "Remaining",
  spent: "Spent",
  spentToday: "Spent today",
  spentMonth: "Spent this month",
  spentTotal: "Spent",
  nextRefill: "Next daily refill",
  monthReset: "Month renews",
  freeNote: (weekly: number, cap: number) =>
    weekly > 0
      ? `${plural(weekly, "coin is", "coins are")} added every Monday while you are active, up to ${cap.toLocaleString("en-GB")}.`
      : "Free coins are granted once and do not refill.",
  nextTopUp: "Next weekly coins",
  recent: "Recent activity",
  noActivity: "No coins spent yet.",
  viewPlans: "View plans",
  upgrade: "Upgrade",
  of: (remaining: number, total: number) => `${remaining.toLocaleString("en-GB")} / ${total.toLocaleString("en-GB")}`,
  coinsCount: (n: number) => plural(n, "coin", "coins"),
  signed: (n: number) => (n > 0 ? `+${n.toLocaleString("en-GB")}` : n.toLocaleString("en-GB")),
  /** Under a next-step option the plan or coins do not allow; selecting it explains why. */
  reasonShort: "Not available: select for details",
  spentAnnouncement: (n: number) => `${plural(n, "coin", "coins")} used`,
  /** Labels for CoinTransaction.action. */
  actionLabels: {
    brief: "Project brief",
    search: "Search",
    "save-paper": "Saved paper",
    "process-pdf": "PDF processed",
    "read-image": "Image read",
    "process-file": "File processed",
    "lit-review": "Literature review",
    "lit-review-short": "Literature review (short)",
    background: "Background of the study",
    "it-report": "IT report",
    "it-report-preview": "IT report (Chapter One)",
    presentation: "Presentation",
    rewrite: "Section rewrite",
    correction: "Correction",
    qa: "Question answered",
    "summary-basic": "Basic summary",
    "summary-detailed": "Detailed summary",
    "summary-academic": "Academic summary",
    "export-pdf": "PDF export",
    "export-docx": "Word export",
    "export-citations": "Citation export",
    "full-project": "Full project",
    "full-proposal": "Full research proposal",
    "full-paper": "Full paper",
    "full-document": "Full document",
    "full-dissertation": "Full dissertation",
    "full-thesis": "Full thesis",
    grant: "Free coins",
    refill: "Daily refill",
    reset: "Monthly coins",
    "top-up": "Weekly coins",
  } as Record<string, string>,
  reasons: {
    NEED_UPGRADE: "This feature is not included in your plan. Upgrade to continue.",
    DAILY_LIMIT: "You have used today's coins. They refill at midnight.",
    POOL_EMPTY: "You have reached this month's coins. Upgrade to Pro or wait for renewal.",
    OUT_OF_COINS: "You have used your free coins. Upgrade to continue writing.",
    LIMIT_REACHED: "You have reached the limit included in your plan. Upgrade for more.",
    DOC_LOCKED:
      "The Free plan includes one document: a literature review or a background of the study. Upgrade to write more.",
    EXPORT_LOCKED: "Upgrade to unlock export.",
    FILE_TOO_LARGE: "This file is larger than your plan allows.",
    QUOTA_FULL: "Your storage is full. Delete some files or upgrade for more space.",
    TYPE_NOT_ALLOWED: "This file type is not included in your plan.",
    EMAIL_UNVERIFIED: "Please verify your email address to start writing.",
  } satisfies Record<ReasonCode, string>,
  /** Pro has no higher plan to move to. */
  poolEmptyPro: "You have reached this month's coins. They renew with your plan.",
  topicLimit: (limit: number) =>
    `Your plan includes ${plural(limit, "research topic", "research topics")}. Upgrade to add more, or continue in one of your existing topics.`,
  upgradeLink: "See plans and upgrade",
  /** Full documents: the work type has its own guided flow or action instead. */
  fullDocumentNotOffered: "A full document is not available for this type of work.",
};

export function reasonMessage(reason: ReasonCode, plan?: string): string {
  if (reason === "POOL_EMPTY" && plan === "pro") return COINS_COPY.poolEmptyPro;
  return COINS_COPY.reasons[reason];
}

/** Reasons where the plans page is the useful next step. */
export function suggestsUpgrade(reason: ReasonCode, plan?: string): boolean {
  if (reason === "EMAIL_UNVERIFIED" || reason === "DAILY_LIMIT") return false;
  if (reason === "POOL_EMPTY") return plan !== "pro";
  return true;
}
