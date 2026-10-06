import type { ReasonCode } from "@/lib/billing/types";

/** Upgrade screen, locked options and placeholders for features that arrive later. */
export const UPGRADE_COPY = {
  title: "Choose a package",
  intro: "Every package includes all features. Choose the one that matches your work.",
  reasons: {
    OUT_OF_COINS: "You have used your free coins. Choose a package to continue writing.",
    RESERVE: "Your remaining coins are kept for your main document. Top up or choose another package for more.",
    DOC_LOCKED: "You've used your free document. Choose a package to write the other one.",
    NEED_UPGRADE: "This feature is included in every package.",
    EXPORT_LOCKED: "This export format is included in every package.",
  } as Partial<Record<ReasonCode, string>>,
  /** Opening sentence of the upgrade screen at each point where the Free tier stops the student. */
  friction: {
    docx: "Word export is included in every package. On Free you can export a PDF with a light Free version mark.",
    citations: "Citation export (BibTeX and RIS) is included in every package.",
    versions: "Version history is included in every package: earlier versions are kept each time a chapter is rewritten.",
    previewChapters: "The remaining chapters unlock with any package. Your preview continues from where it stopped.",
    workType: "Masters dissertations, PhD theses and full presentations are not included in Free.",
    higherDegree: "Masters dissertations and PhD theses are included in every package.",
    presentation: "Full presentations are included in every package.",
  },
  freeDocumentReady: (document: string) =>
    `Your ${document} is ready. Choose a package to export it without the Free version mark, as Word too, and to write every chapter of your project.`,
  documentNames: { "lit-review": "literature review", background: "background of the study" } as Record<string, string>,
  perMonth: "per month",
  oneTime: "one payment",
  vat: "VAT added at checkout.",
  seeAllPlans: "See all prices",
  notNow: "Not now",
  close: "Close",
  /** Next-step bar and locked entries. */
  documentUsed: "You've used your free document. Choose a package to write the other one.",
  availableOnPaid: "Included in every package",
  comingSoon: "Coming soon",
  locked: "Locked",
  exportPdf: "Export as PDF",
  exportComingSoon: "PDF export is coming soon.",
  uploadFiles: "Upload files",
  uploadHint: "Add your own PDFs and photos to use as sources.",
  uploadComingSoon: "File uploads are coming soon.",
  watermark: "Free: PDF exports carry a light mark",
  lockedChapter: "Locked on Free",
  upgrade: "See packages",
};

export function upgradeReasonText(reason: ReasonCode | null | undefined): string {
  return (reason && UPGRADE_COPY.reasons[reason]) || UPGRADE_COPY.intro;
}
