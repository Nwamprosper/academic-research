/**
 * Chapter structure of the industrial training (IT / SIWES) report. Kept in config, not in the prompt
 * text, so it can move to the database (per institution) later. Client-safe.
 */
export type ReportChapter = {
  /** Stable id used for rewrites and version history ("chapter-1" … or "references"). */
  id: string;
  /** Chapter number; null for the unnumbered References section. */
  number: number | null;
  title: string;
  /** What the chapter should cover; sent to the writer as guidance. */
  guidance: string;
};

export const IT_REPORT_CHAPTERS: ReportChapter[] = [
  {
    id: "chapter-1",
    number: 1,
    title: "Introduction and objectives of the training",
    guidance:
      "Introduce the Students Industrial Work Experience Scheme (SIWES) or industrial training in general terms, its purpose in bridging academic study and practice, the student's programme and institution, and the objectives of this training placement. Use the training period and organisation from the project details.",
  },
  {
    id: "chapter-2",
    number: 2,
    title: "Description of the organisation",
    guidance:
      "Describe the training organisation, its location, the unit or department where the training took place, and its activities, only as stated in the project details or uploaded files. Do not invent its history, mission, structure, staff numbers or departments; use placeholders such as [Brief history of the organisation] and [Organisational structure] where these are not given.",
  },
  {
    id: "chapter-3",
    number: 3,
    title: "Training activities and experience",
    guidance:
      "Give a structured account of the tasks and activities carried out, in a sensible order (for example by week, by unit or by type of work), with the tools, procedures and observations described only as stated in the project details and uploaded files (for example logbook pages). This is the main chapter.",
  },
  {
    id: "chapter-4",
    number: 4,
    title: "Challenges encountered and skills gained",
    guidance:
      "Set out the challenges the student met and how they were handled, and the technical and soft skills gained, drawing only on what the project details and uploaded files state. Where none are given, frame this in general terms and add a bracketed note asking the student to add their own.",
  },
  {
    id: "chapter-5",
    number: 5,
    title: "Summary, conclusion and recommendations",
    guidance:
      "Summarise the training, state the conclusion about its value, and give recommendations to the student's institution, the training organisation and the scheme's administrators, in general terms unless the project details give specifics.",
  },
  {
    id: "references",
    number: null,
    title: "References",
    guidance:
      "List nothing yourself. If any selected paper or uploaded document was cited, write one line saying that the references are listed in the Sources section. If nothing was cited, write exactly: [Add references if required by your institution]",
  },
];

/** Free-plan preview ("it-report-preview"): Chapter One and the References line; the rest is shown locked. */
export const IT_REPORT_PREVIEW_CHAPTERS: ReportChapter[] = IT_REPORT_CHAPTERS.filter((c) => c.number === 1 || c.number == null);

/** Chapters a preview leaves out, in order (listed as locked under the report). */
export const IT_REPORT_LOCKED_CHAPTERS: ReportChapter[] = IT_REPORT_CHAPTERS.filter((c) => !IT_REPORT_PREVIEW_CHAPTERS.includes(c));

/** Placeholder written in the References chapter when nothing was cited. */
export const NO_REFERENCES_PLACEHOLDER = "[Add references if required by your institution]";

/** "## Chapter 3: Training activities and experience" or "## References" */
export function chapterHeading(chapter: ReportChapter): string {
  return chapter.number == null ? `## ${chapter.title}` : `## Chapter ${chapter.number}: ${chapter.title}`;
}
