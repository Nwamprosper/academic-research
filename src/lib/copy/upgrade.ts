import type { ReasonCode } from "@/lib/billing/types";

/** Upgrade screen, locked options and placeholders for features that arrive later in Phase 3. */
export const UPGRADE_COPY = {
  title: "Upgrade your plan",
  intro: "Choose the plan that suits your research.",
  reasons: {
    OUT_OF_COINS: "You have used your free coins. Upgrade to continue writing.",
    POOL_EMPTY: "You have reached this month's coins. Upgrade to Pro for more.",
    DOC_LOCKED: "You've used your free document. Upgrade to write the other one.",
    NEED_UPGRADE: "This feature is available on Student and Pro.",
    EXPORT_LOCKED: "Export as PDF is available on Student and Pro.",
  } as Partial<Record<ReasonCode, string>>,
  freeDocumentReady: (document: string) =>
    `Your ${document} is ready. Upgrade to export it as PDF, write your IT report, and upload PDFs and photos.`,
  documentNames: { "lit-review": "literature review", background: "background of the study" } as Record<string, string>,
  perMonth: "per month",
  vat: "VAT added at checkout.",
  seeAllPlans: "See all plans",
  notNow: "Not now",
  close: "Close",
  /** Next-step bar and locked entries. */
  documentUsed: "You've used your free document. Upgrade to write the other one.",
  availableOnPaid: "Available on Student and Pro",
  comingSoon: "Coming soon",
  locked: "Locked",
  exportPdf: "Export as PDF",
  exportComingSoon: "PDF export is coming soon.",
  uploadFiles: "Upload files",
  uploadHint: "Add your own PDFs and photos to use as sources.",
  uploadComingSoon: "File uploads are coming soon.",
  watermark: "Preview – upgrade to export",
};

export function upgradeReasonText(reason: ReasonCode | null | undefined): string {
  return (reason && UPGRADE_COPY.reasons[reason]) || UPGRADE_COPY.intro;
}
