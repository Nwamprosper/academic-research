import type { MainDeliverable, ReasonCode } from "@/lib/billing/types";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const n = (value: number) => value.toLocaleString("en-GB");

/** Coin bag, reminders and permission messages. Neutral wording: "coins", never usage of a service. */
export const COINS_COPY = {
  meterLabel: "Coins",
  meterOpen: "Show coin details",
  pillLeft: (count: number) => `${n(count)} ${count === 1 ? "coin" : "coins"} left`,
  pillLabel: "Coins left. See prices",
  coins: "Coins",
  remaining: "Remaining",
  spent: "Spent",
  spentTotal: "Spent",
  thisMonth: "This month",
  monthReset: "Month renews",
  balance: "Coins",
  ofCycle: (percent: number) => `${percent}% left`,
  monthPool: (remaining: number, pool: number) => `${n(remaining)} of ${n(pool)} this month`,
  kept: (count: number) => `${n(count)} kept from packages and top-ups`,
  freeNote: "Free coins are granted once and do not refill.",
  recent: "Recent activity",
  noActivity: "No coins spent yet.",
  viewPlans: "View prices",
  howCoinsWork: "How coins work",
  topUp: "Top up",
  upgrade: "Buy a package",
  of: (remaining: number, total: number) => `${n(remaining)} / ${n(total)}`,
  coinsCount: (count: number) => plural(count, "coin", "coins"),
  signed: (count: number) => (count > 0 ? `+${n(count)}` : n(count)),
  /** Under a next-step option the plan or coins do not allow; selecting it explains why. */
  reasonShort: "Not available: select for details",
  spentAnnouncement: (count: number) => `${plural(count, "coin", "coins")} used`,
  /** Low-coin reminder (not blocking), once per cycle at 50 % and 30 %. */
  reminder: {
    title: (percent: number) => `${percent}% of your coins left`,
    body50: "You have used half of your coins. It is a good time to write your main document now.",
    body30: "Your coins are running low. Write your main document first so you can finish it.",
    needed: (label: string, coins: number) => `${label} needs about ${plural(coins, "coin", "coins")}.`,
    left: (count: number) => `${plural(count, "coin", "coins")} left`,
    dismiss: "OK",
  },
  /** No coins left: writing stops, everything else keeps working. */
  empty: {
    title: "You have no coins left",
    body: "Writing is paused. You can still search, read and export your work.",
  },
  /** Labels for CoinLedger.action. */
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
    "it-report": "SIWES / IT report",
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
    "full-paper": "Seminar or full paper",
    "full-document": "Full document",
    "full-dissertation": "Full dissertation",
    "full-thesis": "Full thesis",
    grant: "Free coins",
    purchase: "Package coins",
    topup: "Top-up",
    reset: "Monthly coins",
    expiry: "Coins expired",
    seat: "Group seat coins",
    adjust: "Adjustment",
  } as Record<string, string>,
  reasons: {
    NEED_UPGRADE: "This feature needs a paid package. Buy one to continue.",
    OUT_OF_COINS: "You do not have enough coins for this. Top up or buy a package to continue.",
    BUSY: "Another piece of work is being written. Please wait for it to finish.",
    RESERVE: "This would leave too few coins to write your main document. Write it first, or top up.",
    LIMIT_REACHED: "You have reached the limit included in your account. A paid package includes more.",
    DOC_LOCKED: "The free version includes one document: a literature review or a background of the study. Buy a package to write more.",
    EXPORT_LOCKED: "This export format needs a paid package.",
    FILE_TOO_LARGE: "This file is larger than your account allows.",
    QUOTA_FULL: "Your storage is full. Delete some files to make space.",
    TYPE_NOT_ALLOWED: "This file type needs a paid package.",
    EMAIL_UNVERIFIED: "Please verify your email address to start writing.",
    PAUSED: "Writing is paused for a short while. Your coins are safe; please try again later.",
    TOO_FAST: "A lot of work has been started in a short time. Please wait a few minutes and try again.",
  } satisfies Record<ReasonCode, string>,
  /** Free tier out of coins: a package is the next step (top-ups need a package first). */
  outOfCoinsFree: "You have used your free coins. Buy a package to continue writing.",
  upgradeLink: "See prices",
  /** Full documents: the work type has its own guided flow or action instead. */
  fullDocumentNotOffered: "A full document is not available for this type of work.",
};

export function reasonMessage(reason: ReasonCode, context: { paid?: boolean; main?: MainDeliverable | null } = {}): string {
  if (reason === "OUT_OF_COINS" && context.paid === false) return COINS_COPY.outOfCoinsFree;
  if (reason === "RESERVE" && context.main) {
    return `${COINS_COPY.reasons.RESERVE} ${COINS_COPY.reminder.needed(context.main.label, context.main.coins)}`;
  }
  return COINS_COPY.reasons[reason];
}

/** Reasons where the prices page is the useful next step. */
export function suggestsUpgrade(reason: ReasonCode): boolean {
  return reason !== "EMAIL_UNVERIFIED" && reason !== "BUSY" && reason !== "PAUSED";
}
