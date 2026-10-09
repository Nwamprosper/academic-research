import { normaliseWorkType, type WorkType } from "@/lib/work-types";

/**
 * Quality tiers. "standard" is coursework or undergraduate work; "priority" is postgraduate, research or
 * publication work, which gets strict sourcing and an extra verification pass. Coin prices are the same.
 */
export const QUALITY_TIERS = ["standard", "priority"] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];

export function isQualityTier(value: unknown): value is QualityTier {
  return value === "standard" || value === "priority";
}

/** Work types that map to the priority tier. Everything else is standard. */
export const PRIORITY_WORK_TYPES: ReadonlySet<WorkType> = new Set<WorkType>([
  "masters-dissertation",
  "phd-thesis",
  "research-proposal",
  "journal-article",
  "conference-paper",
  "grant-proposal",
]);

export function tierForWorkType(workType: string | null | undefined): QualityTier {
  return PRIORITY_WORK_TYPES.has(normaliseWorkType(workType)) ? "priority" : "standard";
}

/** The tier a project is written in: the user's choice, else the one its work type maps to. */
export function effectiveTier(project: { qualityTier?: string | null; projectType?: string | null }): QualityTier {
  return isQualityTier(project.qualityTier) ? project.qualityTier : tierForWorkType(project.projectType);
}

const PRIORITY_HINT = /\b(ph\.?d|doctoral|thesis|dissertation|master'?s|msc|postgraduate|publication|publish(?:ed|ing)?|journal|manuscript|peer[- ]review(?:ed)?|conference|grant|funding)\b/i;
const STANDARD_HINT = /\b(coursework|assignment|essay|undergraduate|bsc|hnd|term paper|seminar)\b/i;

/** A suggestion from the user's own wording (project title or description), or null when nothing points either way. */
export function suggestTier(text: string | null | undefined): QualityTier | null {
  const value = text ?? "";
  if (PRIORITY_HINT.test(value)) return "priority";
  return STANDARD_HINT.test(value) ? "standard" : null;
}
