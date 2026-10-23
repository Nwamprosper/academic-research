/**
 * What the user is working on (`Project.projectType`, mirrored in the brief's `project_type`). Client-safe.
 * Research types follow the search → pick papers → next step flow; "it-report" and "presentation" open a
 * guided page instead of search results; materials-first types open a materials page (the user's own files or
 * a description, then optional papers, then the full document).
 */

export const WORK_TYPES = [
  "general",
  "undergraduate-project",
  "nd-project",
  "masters-dissertation",
  "phd-thesis",
  "research-proposal",
  "seminar-paper",
  "term-paper",
  "literature-review",
  "journal-article",
  "conference-paper",
  "grant-proposal",
  "technical-report",
  "case-study",
  "capstone-project",
  "institution-document",
  "it-report",
  "presentation",
] as const;

export type WorkType = (typeof WORK_TYPES)[number];

export const DEFAULT_WORK_TYPE: WorkType = "general";

/** The "What are you working on?" list, in display order. `nd-project` stays valid for stored projects but is not offered. */
export const WORK_TYPE_MENU: readonly WorkType[] = [
  "general",
  "undergraduate-project",
  "masters-dissertation",
  "phd-thesis",
  "literature-review",
  "seminar-paper",
  "term-paper",
  "research-proposal",
  "journal-article",
  "conference-paper",
  "grant-proposal",
  "technical-report",
  "case-study",
  "it-report",
  "capstone-project",
  "presentation",
  "institution-document",
];

/** Work types with a guided page instead of search results. */
export const GUIDED_WORK_TYPES: ReadonlySet<WorkType> = new Set<WorkType>(["it-report", "presentation"]);

export type MaterialsFirstType = "technical-report" | "case-study" | "capstone-project" | "institution-document";

/** Work types written from the user's own materials: no search first, papers are optional. */
export const MATERIALS_FIRST_WORK_TYPES: ReadonlySet<WorkType> = new Set<MaterialsFirstType>([
  "technical-report",
  "case-study",
  "capstone-project",
  "institution-document",
]);

export function isMaterialsFirst(value: string | null | undefined): value is MaterialsFirstType {
  return MATERIALS_FIRST_WORK_TYPES.has(value as WorkType);
}

/** Types a research project can switch between on the project page. */
export const RESEARCH_WORK_TYPES: WorkType[] = WORK_TYPE_MENU.filter((t) => !GUIDED_WORK_TYPES.has(t) && !MATERIALS_FIRST_WORK_TYPES.has(t));

export function isWorkType(value: unknown): value is WorkType {
  return typeof value === "string" && (WORK_TYPES as readonly string[]).includes(value);
}

export function isGuidedWorkType(value: string | null | undefined): value is "it-report" | "presentation" {
  return value === "it-report" || value === "presentation";
}

/** Higher degrees (Masters dissertation, PhD thesis): extra sections, longer chapters, Pro only for full documents. */
export const HIGHER_DEGREE_WORK_TYPES: ReadonlySet<WorkType> = new Set<WorkType>(["masters-dissertation", "phd-thesis"]);

export function isHigherDegree(workType: string | null | undefined): boolean {
  return HIGHER_DEGREE_WORK_TYPES.has(normaliseWorkType(workType));
}

/** Values stored before the work-type list existed. */
const LEGACY: Record<string, WorkType> = {
  research: "general",
  other: "general",
  background: "general",
  thesis: "masters-dissertation",
};

/**
 * Maps any stored or typed value to a work type: exact keys, legacy values, then loose wording
 * ("SIWES report", "MSc dissertation", "PhD"). Unknown or empty values become `general`.
 */
export function normaliseWorkType(value: string | null | undefined): WorkType {
  const v = (value ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (!v) return DEFAULT_WORK_TYPE;
  if (isWorkType(v)) return v;
  if (LEGACY[v]) return LEGACY[v];
  if (/^(siwes|industrial-training|internship)/.test(v)) return "it-report";
  if (/(powerpoint|presentation|slides?)/.test(v)) return "presentation";
  if (/capstone/.test(v)) return "capstone-project";
  if (/case-stud/.test(v)) return "case-study";
  if (/technical-report|project-report/.test(v)) return "technical-report";
  if (/conference/.test(v)) return "conference-paper";
  if (/institution/.test(v)) return "institution-document";
  if (/(phd|doctora)/.test(v)) return "phd-thesis";
  if (/(master|msc|mba|ma-|dissertation)/.test(v)) return "masters-dissertation";
  if (/(^nd|ordinary-national-diploma)/.test(v)) return "nd-project";
  if (/(bsc|hnd|undergraduate|final-year|ba-|beng)/.test(v)) return "undergraduate-project";
  if (/(^|-)project$/.test(v)) return "undergraduate-project";
  if (/(grant|funding)/.test(v)) return "grant-proposal";
  if (/proposal/.test(v)) return "research-proposal";
  if (/seminar/.test(v)) return "seminar-paper";
  if (/(term-paper|essay|assignment)/.test(v)) return "term-paper";
  if (/(literature-review|review-of-literature)/.test(v)) return "literature-review";
  if (/(journal|manuscript|article)/.test(v)) return "journal-article";
  if (/thesis/.test(v)) return "masters-dissertation";
  return DEFAULT_WORK_TYPE;
}

/**
 * The project's work type after a change is requested (from Project details or the work-type select).
 * Guided projects (IT report, presentation) and materials-first projects keep their type, and a research
 * project cannot become one of them: those flows have their own pages and are started from home.
 */
export function resolveProjectType(current: string | null | undefined, requested: string | null | undefined): WorkType {
  const now = normaliseWorkType(current);
  if (!requested?.trim()) return now;
  const next = normaliseWorkType(requested);
  const fixed = (t: WorkType) => GUIDED_WORK_TYPES.has(t) || MATERIALS_FIRST_WORK_TYPES.has(t);
  if (fixed(now) || fixed(next)) return now;
  return next;
}

export type HomeRoute = "search" | "guided" | "materials";

/** Where the home form goes for a work type: search results, a new guided project or a new materials project. */
export function homeRouteFor(workType: WorkType): HomeRoute {
  if (GUIDED_WORK_TYPES.has(workType)) return "guided";
  if (MATERIALS_FIRST_WORK_TYPES.has(workType)) return "materials";
  return "search";
}
