/** Export file formats: the document itself (PDF, Word) and citation files (BibTeX, RIS). Client-safe. */
export const DOCUMENT_FORMATS = ["pdf", "docx"] as const;
export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number];

export const CITATION_FORMATS = ["bib", "ris"] as const;
export type CitationFormat = (typeof CITATION_FORMATS)[number];

export const EXPORT_MIME: Record<DocumentFormat | CitationFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  bib: "application/x-bibtex; charset=utf-8",
  ris: "application/x-research-info-systems; charset=utf-8",
};

export const isDocumentFormat = (value: unknown): value is DocumentFormat => value === "pdf" || value === "docx";
export const isCitationFormat = (value: unknown): value is CitationFormat => value === "bib" || value === "ris";

/** A stored row's format; rows from before Word export are PDFs. */
export const documentFormatOf = (value: unknown): DocumentFormat => (value === "docx" ? "docx" : "pdf");
