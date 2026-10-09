import type { WorkType } from "@/lib/work-types";

/** The "What are you working on?" select (home and project page) and the guided project titles. */
export const WORK_TYPE_COPY = {
  label: "What are you working on?",
  projectLabel: "Work type",
  saved: "Work type updated.",
  saveFailed: "The work type could not be changed. Please try again.",
  /** Option text of a work type the plan does not include. */
  lockedOption: (label: string) => `${label} (upgrade)`,
  labels: {
    general: "General research",
    "undergraduate-project": "Undergraduate project (BSc / HND)",
    "nd-project": "ND project",
    "masters-dissertation": "Master's dissertation",
    "phd-thesis": "PhD thesis",
    "research-proposal": "Research proposal",
    "seminar-paper": "Seminar paper",
    "term-paper": "Academic essay",
    "literature-review": "Literature review",
    "journal-article": "Journal article",
    "conference-paper": "Conference paper",
    "grant-proposal": "Grant proposal",
    "technical-report": "Technical report",
    "case-study": "Case study report",
    "capstone-project": "Capstone project",
    "institution-document": "Other institution-specific document",
    "it-report": "SIWES / Industrial training report",
    presentation: "Academic presentation",
  } satisfies Record<WorkType, string>,
  /** Home input for the guided work types. */
  guided: {
    "it-report": { placeholder: "Name of your training organisation (optional)", inputLabel: "Training organisation" },
    presentation: { placeholder: "Title of your presentation (optional)", inputLabel: "Presentation title" },
  },
  /** Home input for the materials-first work types. */
  materials: { placeholder: "Title of your document (optional)", inputLabel: "Document title" },
  start: "Start",
  starting: "Opening your project…",
  itReportTitle: (organisation: string) => (organisation ? `IT report - ${organisation}` : "IT report"),
  presentationTitle: (title: string) => title || "Presentation",
};
