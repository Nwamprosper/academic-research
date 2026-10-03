/**
 * Cover page of an exported PDF, built only from the confirmed project brief. A detail the user did not
 * give appears as a visible bracket placeholder (e.g. "[Student name]") for them to fill in, never invented.
 * Pure and client-safe.
 */
import type { Brief } from "@/lib/brief/schema";
import { EXPORT_COPY } from "@/lib/copy/export";
import type { OutputKind } from "@/lib/generation/types";

export type CoverField = { label: string; value: string; placeholder: boolean };

export type CoverPage = {
  title: string;
  titlePlaceholder: boolean;
  documentType: string;
  /** Q&A: the question asked. */
  question: string | null;
  fields: CoverField[];
  date: string;
};

const LABELS = EXPORT_COPY.cover.labels;
const PLACEHOLDERS = EXPORT_COPY.cover.placeholders;

const PERSON_FIELDS = ["student_name", "matric_number", "programme", "level", "department", "faculty", "institution", "supervisor"] as const;

function field(label: string, value: string | undefined, placeholder: string): CoverField {
  const text = value?.trim() ?? "";
  return text ? { label, value: text, placeholder: false } : { label, value: placeholder, placeholder: true };
}

/** "2 June 2025 – 30 November 2025"; a missing end is a placeholder. Both missing: one placeholder per date. */
function trainingPeriod(brief: Brief | null): CoverField {
  const start = brief?.start_date.trim() ?? "";
  const end = brief?.end_date.trim() ?? "";
  return {
    label: LABELS.period,
    value: `${start || PLACEHOLDERS.start_date} \u2013 ${end || PLACEHOLDERS.end_date}`,
    placeholder: !start || !end,
  };
}

/** Date on the cover, in British form (3 October 2026), on Nigerian time like the rest of the app. */
export function coverDate(now: Date): string {
  return now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
}

export function buildCover(input: {
  brief: Brief | null;
  project: { topic: string; title: string };
  kind: OutputKind;
  question?: string | null;
  now?: Date;
}): CoverPage {
  const { brief, project, kind } = input;
  const titleText = brief?.title_or_topic.trim() || project.topic.trim() || project.title.trim();
  const fields: CoverField[] = PERSON_FIELDS.map((f) => field(LABELS[f], brief?.[f], PLACEHOLDERS[f]));
  if (kind === "it-report") {
    fields.push(field(LABELS.training_organization, brief?.training_organization, PLACEHOLDERS.training_organization));
    fields.push(trainingPeriod(brief));
  }
  return {
    title: titleText || PLACEHOLDERS.title,
    titlePlaceholder: !titleText,
    documentType: EXPORT_COPY.documentTypes[kind],
    question: kind === "qa" ? input.question?.trim() || null : null,
    fields,
    date: coverDate(input.now ?? new Date()),
  };
}
