/**
 * Project brief: the details a student gives about their project (institution, dates, organisation…).
 * Client-safe. Every field is optional; an empty string means "not given" and appears in drafts as a
 * visible placeholder such as [Name of institution], never as an invented value.
 */
import { z } from "zod";
import { BRIEF_COPY } from "@/lib/copy/brief";
import { normaliseWorkType, WORK_TYPES, type WorkType } from "@/lib/work-types";

/** The brief's `project_type` uses the work types (`Project.projectType` is the single source). */
export const PROJECT_TYPES = WORK_TYPES;
export type ProjectType = WorkType;

export const CITATION_STYLES = ["apa", "harvard", "mla", "chicago", "vancouver", "ieee"] as const;
export type CitationStyle = (typeof CITATION_STYLES)[number];

export const BRIEF_FIELDS = [
  "project_type",
  "title_or_topic",
  "institution",
  "faculty",
  "department",
  "programme",
  "level",
  "student_name",
  "matric_number",
  "supervisor",
  "course_code",
  "course_title",
  "training_organization",
  "location",
  "unit",
  "start_date",
  "end_date",
  "tasks_or_activities",
  "citation_style",
  "language",
  "writing_style",
  "length_target",
  "country",
  "document_format",
  "extra_notes",
  "own_work",
  "company_description",
  "exp_orientation",
  "exp_responsibilities",
  "exp_tools",
  "exp_skills",
  "exp_challenges",
  "exp_recommendations",
  "weekly_log",
  "wizard_step",
  "year_established",
  "founder_name",
  "year_registered",
  "staff_count",
  "company_director",
  "company_supervisor",
  "company_history",
  "dedication_text",
  "acknowledgement_text",
] as const;
export type BriefField = (typeof BRIEF_FIELDS)[number];

export type Brief = Record<BriefField, string>;

export type BriefWarning = { field: BriefField; message: string };

/** Kept for briefs saved before "Other notes" was removed; never shown in the form or read from descriptions. */
export const RETIRED_FIELDS: ReadonlySet<BriefField> = new Set(["extra_notes"]);

/** Optional facts about the host company that the training wizard asks for (never invented when blank). */
export const COMPANY_FACT_FIELDS = [
  "year_established",
  "founder_name",
  "year_registered",
  "staff_count",
  "company_director",
  "company_supervisor",
  "company_history",
] as const satisfies readonly BriefField[];

/**
 * Saved on its own from the materials page ("Describe your work"); never read from a description, never
 * part of the details form, and kept when the details are saved.
 */
export const SEPARATE_FIELDS: ReadonlySet<BriefField> = new Set([
  "writing_style",
  "own_work",
  "company_description",
  "exp_orientation",
  "exp_responsibilities",
  "exp_tools",
  "exp_skills",
  "exp_challenges",
  "exp_recommendations",
  "weekly_log",
  "wizard_step",
  ...COMPANY_FACT_FIELDS,
  "dedication_text",
  "acknowledgement_text",
]);

/** The answers the industrial-training wizard collects (all optional), in the order they are asked. */
export const EXPERIENCE_FIELDS = ["exp_orientation", "exp_responsibilities", "exp_tools", "exp_skills", "exp_challenges", "exp_recommendations"] as const satisfies readonly BriefField[];

/** Fields the wizard may save, step by step. */
export const WIZARD_FIELDS: readonly BriefField[] = [
  "writing_style",
  "student_name",
  "matric_number",
  "institution",
  "faculty",
  "department",
  "programme",
  "supervisor",
  "level",
  "start_date",
  "end_date",
  "training_organization",
  "location",
  "unit",
  "company_description",
  ...COMPANY_FACT_FIELDS,
  "dedication_text",
  "acknowledgement_text",
  ...EXPERIENCE_FIELDS,
  "weekly_log",
  "wizard_step",
];

/** Fields read from a description and listed in the saved summary. */
export const ACTIVE_FIELDS: BriefField[] = BRIEF_FIELDS.filter((f) => !RETIRED_FIELDS.has(f) && !SEPARATE_FIELDS.has(f));

/** Fields shown as multi-line inputs. */
export const LONG_FIELDS: ReadonlySet<BriefField> = new Set(["tasks_or_activities", "document_format", "extra_notes", "own_work", "company_description", "company_history", "dedication_text", "acknowledgement_text", ...EXPERIENCE_FIELDS, "weekly_log"]);

/** Form layout: fields grouped under headings. */
export const BRIEF_GROUPS: { id: keyof typeof BRIEF_COPY.groups; fields: BriefField[] }[] = [
  { id: "project", fields: ["project_type", "title_or_topic", "student_name", "matric_number", "supervisor", "course_code", "course_title"] },
  { id: "institution", fields: ["institution", "faculty", "department", "programme", "level", "country"] },
  {
    id: "training",
    fields: ["training_organization", "location", "unit", "start_date", "end_date", "tasks_or_activities"],
  },
  { id: "writing", fields: ["citation_style", "language", "length_target", "document_format"] },
];

/**
 * Form layout of the editable fields. The work type is chosen on its own (home or the project page), so
 * `project_type` is never edited here; an IT report puts the training details first and skips the length.
 */
export function briefFormGroups(variant: "research" | "it-report"): typeof BRIEF_GROUPS {
  const groups = BRIEF_GROUPS.map((g) => ({ ...g, fields: g.fields.filter((f) => f !== "project_type") }));
  if (variant === "research") return groups;
  const byId = new Map(groups.map((g) => [g.id, g]));
  return [
    byId.get("training")!,
    byId.get("project")!,
    byId.get("institution")!,
    { id: "writing", fields: ["citation_style", "language", "document_format"] },
  ];
}

export const BRIEF_DEFAULTS: Pick<Brief, "citation_style" | "language" | "writing_style"> = {
  citation_style: "apa",
  language: "British English",
  writing_style: "first",
};

const MAX_LENGTH: Partial<Record<BriefField, number>> = {
  title_or_topic: 300,
  tasks_or_activities: 2000,
  document_format: 1000,
  extra_notes: 2000,
  own_work: 6000,
  company_description: 1200,
  company_history: 1200,
  dedication_text: 1000,
  acknowledgement_text: 3000,
  exp_orientation: 1500,
  exp_responsibilities: 1500,
  exp_tools: 1500,
  exp_skills: 1500,
  exp_challenges: 1500,
  exp_recommendations: 1500,
  weekly_log: 6000,
  wizard_step: 1,
};
const DEFAULT_MAX = 200;

export function maxLengthOf(field: BriefField): number {
  return MAX_LENGTH[field] ?? DEFAULT_MAX;
}

/** The description box limit (characters). */
export const MAX_BRIEF_TEXT = 6000;
export const MIN_BRIEF_TEXT = 15;

export function emptyBrief(): Brief {
  const brief = Object.fromEntries(BRIEF_FIELDS.map((f) => [f, ""])) as Brief;
  return { ...brief, ...BRIEF_DEFAULTS };
}

function clean(value: unknown, field: BriefField): string {
  if (typeof value === "number" && Number.isFinite(value)) value = String(value);
  if (typeof value !== "string") return "";
  const multiLine = LONG_FIELDS.has(field);
  const text = multiLine
    ? value.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim()
    : value.replace(/\s+/g, " ").trim();
  // Placeholder-like answers from the reader count as blank.
  if (/^(n\/?a|none|null|unknown|not (given|stated|provided|specified)|-+)$/i.test(text)) return "";
  return text;
}

function normaliseProjectType(value: string): ProjectType | "" {
  return value.trim() ? normaliseWorkType(value) : "";
}

function normaliseCitationStyle(value: string): CitationStyle {
  const v = value.trim().toLowerCase();
  return (CITATION_STYLES as readonly string[]).find((s) => v.startsWith(s)) as CitationStyle | undefined ?? "apa";
}

/**
 * Coerces any input (form data, stored JSON, parsed reader output) into a complete Brief: unknown keys
 * dropped, strings trimmed, blank-like answers emptied, defaults for citation style and language.
 * Does not truncate; `validateBrief` reports values that are too long.
 */
export function normaliseBrief(input: unknown): Brief {
  const source = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const brief = emptyBrief();
  for (const field of BRIEF_FIELDS) brief[field] = clean(source[field], field);
  brief.project_type = normaliseProjectType(brief.project_type);
  brief.citation_style = normaliseCitationStyle(brief.citation_style);
  if (!brief.language) brief.language = BRIEF_DEFAULTS.language;
  brief.writing_style = brief.writing_style === "impersonal" ? "impersonal" : "first";
  return brief;
}

const briefSchema = z.object(
  Object.fromEntries(
    BRIEF_FIELDS.map((field) => {
      if (field === "project_type") return [field, z.union([z.enum(PROJECT_TYPES), z.literal("")])];
      if (field === "citation_style") return [field, z.enum(CITATION_STYLES)];
      return [field, z.string().max(maxLengthOf(field))];
    }),
  ) as Record<BriefField, z.ZodType<string>>,
);

export type BriefValidation =
  | { ok: true; brief: Brief; warnings: BriefWarning[] }
  | { ok: false; errors: Partial<Record<BriefField, string>> };

/** Normalises, then checks lengths and allowed values. Plausibility issues are warnings, not errors. */
export function validateBrief(input: unknown, now = new Date()): BriefValidation {
  const brief = normaliseBrief(input);
  const parsed = briefSchema.safeParse(brief);
  if (!parsed.success) {
    const errors: Partial<Record<BriefField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as BriefField;
      errors[field] = BRIEF_COPY.warnings.tooLong;
    }
    return { ok: false, errors };
  }
  return { ok: true, brief, warnings: briefWarnings(brief, now) };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Best-effort reading of a date the user typed ("2025-06-02", "02/06/2025", "June 2025", "2025").
 * Returns the first day of the period it names, in UTC, or null. Day/month order is British (DD/MM).
 */
export function parseLooseDate(value: string): Date | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  let m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(v);
  if (m) return utc(+m[1], +m[2], m[3] ? +m[3] : 1);
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(v);
  if (m) return utc(+m[3], +m[2], +m[1]);
  m = /^(?:(\d{1,2})(?:st|nd|rd|th)?\s+)?([a-z]{3,})\.?,?\s+(\d{4})$/.exec(v);
  if (m) {
    const month = MONTHS.indexOf(m[2].slice(0, 3)) + 1;
    if (month > 0) return utc(+m[3], month, m[1] ? +m[1] : 1);
  }
  m = /^([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(v);
  if (m) {
    const month = MONTHS.indexOf(m[1].slice(0, 3)) + 1;
    if (month > 0) return utc(+m[3], month, +m[2]);
  }
  m = /^(\d{4})$/.exec(v);
  if (m) return utc(+m[1], 1, 1);
  return null;
}

function utc(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2200) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 ? date : null;
}

/** Deterministic plausibility checks, shown next to the fields on the confirmation card. */
export function briefWarnings(brief: Brief, now = new Date()): BriefWarning[] {
  const warnings: BriefWarning[] = [];
  const start = parseLooseDate(brief.start_date);
  const end = parseLooseDate(brief.end_date);
  if (start && end && end.getTime() < start.getTime()) {
    warnings.push({ field: "end_date", message: BRIEF_COPY.warnings.endBeforeStart });
  }
  const yearAhead = now.getTime() + 366 * 24 * 60 * 60 * 1000;
  if (start && start.getTime() > yearAhead) {
    warnings.push({ field: "start_date", message: BRIEF_COPY.warnings.startInFuture });
  }
  return warnings;
}

/** Merges warnings, one per field and message. */
export function mergeWarnings(...lists: BriefWarning[][]): BriefWarning[] {
  const seen = new Set<string>();
  const out: BriefWarning[] = [];
  for (const w of lists.flat()) {
    const key = `${w.field}|${w.message.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}

/** Fields that carry a value the user gave (defaults for citation style and language do not count). */
export function filledFields(brief: Brief): BriefField[] {
  return ACTIVE_FIELDS.filter((f) => {
    if (!brief[f]) return false;
    if (f === "citation_style" || f === "language") return brief[f] !== BRIEF_DEFAULTS[f];
    return true;
  });
}

export function isBriefEmpty(brief: Brief): boolean {
  return filledFields(brief).length === 0;
}

export type BriefConflict = { field: BriefField; current: string; proposed: string };

/** Fields where a newly read value differs from a value already saved. Blank values never conflict. */
export function briefConflicts(current: Brief | null, proposed: Brief): BriefConflict[] {
  if (!current) return [];
  const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();
  return filledFields(proposed)
    .filter((field) => current[field] && !same(current[field], proposed[field]))
    .filter((field) => !((field === "citation_style" || field === "language") && current[field] === BRIEF_DEFAULTS[field]))
    .map((field) => ({ field, current: current[field], proposed: proposed[field] }));
}

/**
 * Proposed values merged over the saved brief: a field the description left blank keeps its saved value;
 * conflicting fields take the proposed value until the user chooses otherwise.
 */
export function mergeBriefs(current: Brief | null, proposed: Brief): Brief {
  if (!current) return proposed;
  const merged = { ...current };
  for (const field of filledFields(proposed)) merged[field] = proposed[field];
  return merged;
}

/** Short stable hash of a brief (FNV-1a), for logs and cache keys. */
export function briefHash(brief: Brief | null): string {
  if (!brief) return "none";
  const text = BRIEF_FIELDS.map((f) => `${f}=${brief[f]}`).join("\n");
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** The student's own description of the work, confirmed brief or not. */
export function ownWorkOf(briefJson: unknown): string {
  return normaliseBrief(briefJson).own_work;
}

/** The stored brief of a project, or null when none has been confirmed. */
export function storedBrief(project: { briefJson: unknown; briefConfirmedAt: Date | null }): Brief | null {
  if (!project.briefConfirmedAt || !project.briefJson) return null;
  return normaliseBrief(project.briefJson);
}
