/**
 * School formats (`Project.schoolFormat`; null = the default structure). The data lives in the profile registry
 * (`@/lib/schools/profile`); this module resolves a project's school and applies a school's body to a template.
 * Unknown ids fall back to the default. To add a school, add an entry to `PROFILES` and, if it needs its own
 * chapter instructions, a prompt in `full-document/prompts.ts`. Client-safe.
 */
import { DEFAULT_PROFILE, docTypeProfile, PROFILES, type DocTypeProfile, type SchoolChapter } from "@/lib/schools/profile";
import type { Chapter, ResolvedTemplate, StructureOp, Template } from "./schema";

export type { SchoolChapter, SchoolSection } from "@/lib/schools/profile";

export type School = { id: string; name: string };

/** Chapter id of an unnumbered closing chapter. */
export const UNNUMBERED_CHAPTER_ID = "conclusion";

/** Every choice a student can save, the explicit "Default" included. */
export const SCHOOLS: readonly School[] = [DEFAULT_PROFILE, ...PROFILES].map((p) => ({ id: p.id, name: p.name }));

/** The school for a stored id, or undefined (default behaviour) for null and unknown ids. */
export function schoolFor(id: string | null | undefined): School | undefined {
  return SCHOOLS.find((s) => s.id === id);
}

/** The school id when the school has rules for this work type; otherwise the default (null). */
export function schoolOf(workType: string | null | undefined, schoolFormat: string | null | undefined): string | null {
  const school = schoolFor(schoolFormat);
  return school && docTypeProfile(school.id, workType) ? school.id : null;
}

/** Whether a stored value is a known school id. */
export const isSchoolId = (value: unknown): value is string => typeof value === "string" && SCHOOLS.some((s) => s.id === value);

/** Chapters of a school's seminar-paper body as template chapters (ids ch1, ch2 ...; the unnumbered one keeps its own id). */
export function schoolBody(chapters: SchoolChapter[]): Chapter[] {
  let n = 0;
  return chapters.map((c) => {
    const id = c.unnumbered ? UNNUMBERED_CHAPTER_ID : `ch${++n}`;
    return {
      id,
      title: c.title,
      requirement: "required" as const,
      purpose: c.purpose,
      word_range: c.words,
      sections: (c.sections ?? []).map((s, i) => ({
        id: `${id}-s${i + 1}`,
        title: s.title,
        requirement: "required" as const,
        ...(s.hint ? { content_hint: s.hint } : {}),
      })),
    };
  });
}

/** The ids a structure op needs to find in the template (a removal or replacement target, an insertion anchor). */
function opApplies(op: StructureOp, front: Set<string>, all: Set<string>): boolean {
  if (op.op === "remove" || op.op === "replace") return all.has(op.target_id);
  if (op.op === "add") {
    const anchor = op.position?.after_id ?? op.position?.before_id;
    const own = (op.value as { id?: string }).id;
    return (!anchor || front.has(anchor)) && !(own && all.has(own));
  }
  return false;
}

/**
 * A school's template layer for one document type: its body (replacing the default chapters), its edits to
 * the preliminary pages (those that apply to this document) and its formatting. It sits after the country layer
 * and before the student's own format guide and instructions, so what the student states still wins.
 */
export function schoolLayer(base: ResolvedTemplate, doc: DocTypeProfile, parentId: string, schoolId: string): Template {
  const baseBody = base.structure.body;
  const body = typeof doc.body === "function" ? doc.body(baseBody) : doc.body ? schoolBody(doc.body) : null;
  const front = new Set(base.structure.front_matter.map((f) => f.id));
  const all = new Set([...front, ...baseBody.map((c) => c.id), ...base.structure.back_matter.map((b) => b.id)]);
  const ops: StructureOp[] = [
    ...(doc.frontOps ?? []).filter((op) => opApplies(op, front, all)),
    ...(body
      ? [
          ...baseBody.map((c): StructureOp => ({ op: "remove", target_id: c.id })),
          ...body.map((value): StructureOp => ({ op: "add", zone: "body", value })),
        ]
      : []),
  ];
  return {
    template_id: `${parentId}.school.${schoolId}`,
    version: { label: schoolId, effective_year: 2026 },
    layer: "institution",
    scope: {},
    extends: parentId,
    status: "validated",
    structure: ops.length ? { ops } : undefined,
    formatting: doc.formatting,
  };
}
