/**
 * School formats of a Seminar Paper (`Project.schoolFormat`; null = the default structure). A school is an id, a
 * name and a chapter template that replaces the default body; everything else (front pages, formatting, back
 * matter, citation rules) is unchanged. Unknown ids fall back to the default. To add a school, add an entry to
 * `SCHOOLS` and, if it needs its own chapter instructions, a prompt in `full-document/prompts.ts`. Client-safe.
 */
import { normaliseWorkType } from "@/lib/work-types";
import type { Chapter } from "./schema";

export type SchoolSection = { title: string; hint?: string };

export type SchoolChapter = {
  title: string;
  words: [number, number];
  purpose: string;
  sections?: SchoolSection[];
  /** Printed as a bare heading ("CONCLUSION"), not "Chapter N: ...". */
  unnumbered?: boolean;
};

export type School = { id: string; name: string; chapters: SchoolChapter[] };

/** Chapter id of an unnumbered closing chapter. */
export const UNNUMBERED_CHAPTER_ID = "conclusion";

const ASPECT =
  "Short opening paragraph, then numbered sections and sub-sections, each with a definition, how it works, an example and a citation. The title is a working title.";

/** Unizik: a single-topic literature review, general to specific, over about 10,000 words (30+ pages). */
const UNIZIK: School = {
  id: "unizik",
  name: "Unizik",
  chapters: [
    {
      title: "Introduction",
      words: [1500, 2200],
      purpose: "Introduce the topic in general terms: its concept, history and principles. No methodology, hypotheses or study of the student's own.",
      sections: [
        { title: "Concept", hint: "Define the topic from at least two sources, each cited." },
        { title: "History", hint: "How the topic developed. If it has no meaningful history, title this section Background instead." },
        { title: "Principles", hint: "The principles it rests on. If none apply, title this section Scope and Theoretical Basis instead." },
      ],
    },
    { title: "Nature and Basic Concepts", words: [2000, 3000], purpose: `Aspect: what the topic is. ${ASPECT}` },
    { title: "Types and Methods", words: [2000, 3000], purpose: `Aspect: the kinds, techniques or methods. Bold each type or technique name. ${ASPECT}` },
    { title: "Factors Affecting the Topic", words: [2000, 3000], purpose: `Aspect: the factors that affect it. Bold each factor name. ${ASPECT}` },
    {
      title: "Applications, Advantages and Disadvantages",
      words: [2000, 3000],
      purpose: `Aspect: applications, strengths and limits. ${ASPECT} End with Advantages and Disadvantages bullet lists (5 to 6 each) where they fit.`,
    },
    {
      title: "CONCLUSION",
      words: [400, 700],
      purpose: "Unnumbered. 3 to 4 paragraphs that draw together what the review covered. No new facts and no citations.",
      unnumbered: true,
    },
  ],
};

export const SCHOOLS: readonly School[] = [UNIZIK];

/** The school for a stored id, or undefined (default behaviour) for null and unknown ids. */
export function schoolFor(id: string | null | undefined): School | undefined {
  return SCHOOLS.find((s) => s.id === id);
}

/** The school format applies to seminar papers only; anything else (or an unknown id) is the default (null). */
export function schoolOf(workType: string | null | undefined, schoolFormat: string | null | undefined): string | null {
  return normaliseWorkType(workType) === "seminar-paper" ? (schoolFor(schoolFormat)?.id ?? null) : null;
}

/** Whether a stored value is a known school id. */
export const isSchoolId = (value: unknown): value is string => typeof value === "string" && SCHOOLS.some((s) => s.id === value);

/** Chapters of a school's template as template chapters (ids ch1, ch2 ...; the unnumbered one keeps its own id). */
export function schoolBody(school: School): Chapter[] {
  let n = 0;
  return school.chapters.map((c) => {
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

/**
 * The template with the school's chapters as its body. A body the student's own outline or format guide has
 * already changed (titles no longer those of the default chapters) is kept, so their titles win.
 */
export function applySchool<T extends { structure: { body: Chapter[] } }>(template: T, schoolId: string | null | undefined, defaultTitles: string[]): T {
  const school = schoolFor(schoolId);
  if (!school) return template;
  const current = template.structure.body.map((c) => c.title);
  if (current.length !== defaultTitles.length || current.some((t, i) => t !== defaultTitles[i])) return template;
  return { ...template, structure: { ...template.structure, body: schoolBody(school) } };
}
