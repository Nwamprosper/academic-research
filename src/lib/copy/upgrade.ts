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
    EXPORT_LOCKED: "This export format is not included in your plan.",
  } as Partial<Record<ReasonCode, string>>,
  /** Opening sentence of the upgrade screen at each point where the plan stops the student. */
  friction: {
    docx: "Word export is available on Student and Pro. On the Free plan you can export a PDF with a light Free plan mark.",
    citations: "Citation export (BibTeX and RIS) is available on Pro.",
    versions: "Version history is available on Pro: earlier versions are kept each time a chapter is rewritten.",
    previewChapters: "The remaining chapters unlock on Student and Pro. Your preview continues from where it stopped.",
    workType: "Masters dissertations, PhD theses and presentations are not included in the Free plan.",
    higherDegree: "Masters dissertations and PhD theses are available on Pro.",
    presentation: "Presentations are available on Student and Pro.",
  },
  freeDocumentReady: (document: string) =>
    `Your ${document} is ready. Upgrade to export it without the Free plan mark, as Word too, and to write every chapter of your project.`,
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
  watermark: "Free plan: PDF exports carry a light mark",
  lockedChapter: "Locked on the Free plan",
  upgrade: "Upgrade",
};

export function upgradeReasonText(reason: ReasonCode | null | undefined): string {
  return (reason && UPGRADE_COPY.reasons[reason]) || UPGRADE_COPY.intro;
}
