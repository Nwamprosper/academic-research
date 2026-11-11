import type { ReasonCode } from "@/lib/billing/types";
import type { FileStatus, UploadKind } from "@/lib/uploads/kinds";

const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/** Files section on the project page, upload errors, file download and privacy notes. */
export const UPLOADS_COPY = {
  title: "Files",
  intro: "Add your own documents to use as sources alongside the selected papers.",
  notSetUp: "File uploads are not set up yet.",
  devStorage: "Development storage: files are saved on this computer.",
  privacy: "Your files are private. They are processed by our service providers only to prepare your work.",
  privacyLink: "Privacy",
  dropHere: "Drag files here, or",
  choose: "choose files",
  dropActive: "Drop files to upload",
  accepted: (types: string) => `Accepted: ${types}`,
  sizeLimits: (file: string, image: string | null) =>
    image ? `Up to ${file} per document and ${image} per image.` : `Up to ${file} per file.`,
  storage: (used: string, quota: string) => `${used} of ${quota} used`,
  storageLabel: "Storage",
  empty: "No files yet.",
  kindNames: {
    pdf: "PDF",
    image: "Images (PNG, JPEG, WebP)",
    docx: "Word (DOCX)",
    pptx: "PowerPoint (PPTX)",
    txt: "Text (TXT)",
    md: "Markdown (MD)",
    csv: "CSV",
    xlsx: "Excel (XLSX)",
  } satisfies Record<UploadKind, string>,
  kindShort: {
    pdf: "PDF",
    image: "Image",
    docx: "Word",
    pptx: "Slides",
    txt: "Text",
    md: "Markdown",
    csv: "CSV",
    xlsx: "Excel",
  } satisfies Record<UploadKind, string>,
  status: {
    pending: "Waiting to upload",
    uploaded: "Uploaded",
    processing: "Processing",
    ready: "Ready",
    failed: "Failed",
  } satisfies Record<FileStatus, string>,
  uploading: (percent: number) => `Uploading ${percent}%`,
  checking: "Checking file",
  pages: (n: number) => count(n, "page", "pages"),
  notIndexed: "Still being prepared. It will be included the next time a document is written.",
  checkText: "Check extracted text",
  hideText: "Hide extracted text",
  previewNote: "The first part of the text read from this file.",
  imageNotice: "Text read from images may contain mistakes. Please check it.",
  noPreview: "No text could be read from this file.",
  textLooksRight: "Text looks right",
  download: "Download",
  retry: "Retry",
  remove: "Delete",
  removeConfirm: (name: string) => `Delete "${name}"? The file and its extracted text will be removed.`,
  removeYes: "Delete file",
  cancel: "Cancel",
  removed: "File deleted.",
  removeFailed: "The file could not be deleted. Please try again.",
  retryFailed: "The file could not be processed again. Please try again later.",
  confirmFailed: "Your choice could not be saved. Please try again.",
  /** Upload and processing errors (neutral; reason codes map through `uploadReasonMessage`). */
  /** Shown for an older Word file (.doc): it is not read, and the fix is one step in Word. */
  legacyWord: "Older Word files (.doc) cannot be read. Open the file in Word, choose Save As, pick Word Document (.docx), and upload that copy.",
  errors: {
    notSetUp: "File uploads are not set up yet.",
    unauthorised: "Please sign in to upload files.",
    projectNotFound: "This project could not be found.",
    fileNotFound: "This file could not be found.",
    invalidRequest: "The upload request was not valid. Please try again.",
    tooMany: "Too many uploads in a short time. Please wait a minute and try again.",
    uploadFailed: "The upload did not finish. Please try again.",
    typeMismatch: "This file's contents do not match its type. Please upload a valid file.",
    unreadable: "This file could not be read. It may be damaged or protected with a password.",
    encrypted: "This PDF is protected with a password. Please upload a copy without a password.",
    tooManyPages: (max: number) => `This PDF has more than ${count(max, "page", "pages")}, which is more than your plan allows.`,
    noText: "No text could be read from this file.",
    imagesUnavailable: "Reading images is unavailable right now. Please try again later.",
    processingFailed: "This file could not be processed. Please try again later.",
    interrupted: "Processing was interrupted. Please try again.",
    downloadFailed: "This file could not be downloaded. Please try again later.",
  },
  reasons: {
    TYPE_NOT_ALLOWED: "This file type is not included in your plan.",
    FILE_TOO_LARGE: "This file is larger than your plan allows.",
    LIMIT_REACHED: "You have reached this month's uploads for this file type. Upgrade for more, or wait until next month.",
    QUOTA_FULL: "Your storage is full. Delete some files or upgrade for more space.",
    NEED_UPGRADE: "File uploads are included in every package.",
    EMAIL_UNVERIFIED: "Please verify your email address to upload files.",
  } as Partial<Record<ReasonCode, string>>,
  /** "+" button in the next-step bar and its dialog. */
  addMaterials: "Add materials",
  addDialogTitle: "Add materials to this project",
  addDialogBody:
    "You are about to upload files related to this project, such as your results, logbook pages, notes or reference documents. They stay private to your account. Your files are used together with your selected papers when writing.",
  addDialogTypes: "Accepted file types on your plan",
  addDialogChoose: "Choose files",
  addDialogDrop: "Drag files here, or click to choose",
  dropOnBar: "Drop files to add them to this project",
  /** A file marked as the project's format guide (one per project; the newest replaces the previous one). */
  formatGuide: {
    use: "Use as format guide",
    stop: "Stop using as format guide",
    badge: "Format guide",
    note: "Its page layout, fonts, spacing, numbering and chapter arrangement are followed. Formatting you type in Project details takes priority.",
    reading: "Reading the format from this file.",
    summary: (line: string) => `From your format guide: ${line}`,
    notReady: "The file must finish processing before it can be used as a format guide.",
    failed: "The format guide could not be updated. Please try again.",
  },
  /** Citation details of an uploaded document (Files page). */
  cite: {
    add: "Add details",
    edit: "Edit details",
    citedAs: (label: string) => `Cited as: ${label}`,
    unpublished: "Unpublished document",
    prompt: "Please confirm the details so this document is cited properly.",
    title: "Title",
    authors: "Authors (one per line)",
    year: "Year",
    source: "Journal or publisher",
    doi: "DOI",
    save: "Save details",
    saved: "Details saved.",
    failed: "The details could not be saved. Please try again.",
    note: "Only what you enter here is used. Leave a box empty if you do not know it.",
  },
  /** Sources list on the output page. */
  unpublishedDocument: (name: string) => `Unpublished document: ${name}`,
  yourFile: "Your file",
};

export function uploadReasonMessage(reason: ReasonCode, fallback: string): string {
  return UPLOADS_COPY.reasons[reason] ?? fallback;
}

/** /privacy page. */
export const PRIVACY_COPY = {
  title: "Privacy",
  intro:
    "This page explains how your account details, projects and uploaded files are handled. It will be expanded before public launch.",
  sections: [
    {
      heading: "Your account and projects",
      body: [
        "Your projects, selected papers, documents and files are private to your account. Other users cannot see them.",
        "Paper details come from public academic databases (OpenAlex, Semantic Scholar and Unpaywall).",
      ],
    },
    {
      heading: "Uploaded files",
      body: [
        "Files you upload are stored privately and are only ever sent back to you after you sign in. We never publish them or share links to them.",
        "To prepare your work, the text of your files and selected papers is processed by a third-party service provider, Anthropic (reading images, summaries and writing). Search indexing runs on our own database. The provider processes the content only to provide the service to us.",
        "Text read from images may contain mistakes. You can check the extracted text of every file before using it.",
      ],
    },
    {
      heading: "How long we keep files",
      body: [
        "Uploaded files are kept while your subscription is active and you can delete them at any time. Deleting a file, a project or your account deletes the stored files.",
        "If your plan lapses, your files are kept for 60 days so you can renew or download them, and are then deleted. We send reminders before deletion.",
        "Exported documents are kept for 7 days and then deleted.",
      ],
    },
  ],
  updated: "Last updated: 3 October 2026",
};
