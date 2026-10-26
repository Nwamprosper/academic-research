/**
 * Cover page of an exported PDF, built only from the confirmed project brief. A detail the user did not
 * give appears as a visible bracket placeholder (e.g. "[Student name]") for them to fill in, never invented.
 * Pure and client-safe.
 */
import { parseLooseDate, type Brief } from "@/lib/brief/schema";
import { EXPORT_COPY } from "@/lib/copy/export";
import type { LayoutKind } from "@/lib/templates/layout";

export type CoverField = { label: string; value: string; placeholder: boolean };

export type CoverPage = {
  title: string;
  titlePlaceholder: boolean;
  documentType: string;
  /** Q&A: the question asked. */
  question: string | null;
  fields: CoverField[];
  /** The same details by name, for the formal title and sign-off pages. */
  details: Record<CoverKey, CoverField>;
  date: string;
  /** "October 2026", printed at the foot of the title page. */
  monthYear: string;
  /** Academic session of the date, "2026/2027" (sessions start in September). */
  session: string;
};

export type CoverKey = (typeof PERSON_FIELDS)[number] | "training_organization" | "period";

const LABELS = EXPORT_COPY.cover.labels;
const PLACEHOLDERS = EXPORT_COPY.cover.placeholders;

const PERSON_FIELDS = ["student_name", "matric_number", "programme", "level", "department", "faculty", "institution", "supervisor", "course_code", "course_title"] as const;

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
  kind: LayoutKind;
  question?: string | null;
  /** Overrides the kind's document type line (a full document passes its work type, e.g. "Master's dissertation"). */
  documentType?: string;
  now?: Date;
}): CoverPage {
  const { brief, project, kind } = input;
  const titleText = brief?.title_or_topic.trim() || project.topic.trim() || project.title.trim();
  const person = PERSON_FIELDS.map((f) => field(LABELS[f], brief?.[f], PLACEHOLDERS[f]));
  const organisation = field(LABELS.training_organization, brief?.training_organization, PLACEHOLDERS.training_organization);
  const period = trainingPeriod(brief);
  // The plain cover lists the usual details; the course fields appear only where a template's title page asks for them.
  const listed = person.filter((_, i) => !["course_code", "course_title"].includes(PERSON_FIELDS[i]));
  const fields: CoverField[] = kind === "it-report" ? [...listed, organisation, period] : listed;
  const details = {
    ...Object.fromEntries(PERSON_FIELDS.map((f, i) => [f, person[i]])),
    training_organization: organisation,
    period,
  } as Record<CoverKey, CoverField>;
  // Research work keeps its month and year of submission in end_date; an IT report's end_date is the training end.
  const submitted = kind !== "it-report" && brief?.end_date ? parseLooseDate(brief.end_date) : null;
  const now = input.now ?? new Date();
  const printed = submitted ?? now;
  return {
    title: titleText || PLACEHOLDERS.title,
    titlePlaceholder: !titleText,
    documentType: input.documentType?.trim() || EXPORT_COPY.documentTypes[kind],
    question: kind === "qa" ? input.question?.trim() || null : null,
    fields,
    details,
    date: coverDate(now),
    monthYear: printed.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Africa/Lagos" }),
    session: academicSession(printed),
  };
}

export function academicSession(now: Date): string {
  const [month, year] = now.toLocaleDateString("en-GB", { month: "numeric", year: "numeric", timeZone: "Africa/Lagos" }).split("/").map(Number);
  const start = month >= 9 ? year : year - 1;
  return `${start}/${start + 1}`;
}
