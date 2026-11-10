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
    title: "Introduction",
    guidance:
      "Introduce the Students Industrial Work Experience Scheme (SIWES) and its purpose in bridging academic study and practice, the student's programme and institution, the organisation and period of the placement, and the aims and objectives of this training. Use the training period and organisation from the project details; objectives are stated in general terms appropriate to the programme.",
  },
  {
    id: "chapter-2",
    number: 2,
    title: "Profile of the Host Organisation",
    guidance:
      "Profile the host organisation: who it is, where it is, what it does, the industry it belongs to and the unit or department of attachment. Build it from the organisation details the student gave. Where the student gave little, write a professional general account of the organisation's industry, typical structure and activities, framed as general description. Use the company facts the student supplied (year established, founder, year registered, number of staff, director, company supervisor, history) exactly as given, in an 'Organisational Structure' subsection (### heading) and the profile text; do not change or embellish them. Never state a specific founding date, registration year, staff number, named person or product that was not given; where such a specific fact would naturally appear, write a visible placeholder in square brackets. Include a short '### Organisational Structure' subsection that describes the structure in general terms only (or from the facts given); if an organisational chart is uploaded it is inserted automatically at the end of that subsection, so do not add a figure line, a figure number or a caption for it, and do not say what the chart shows beyond what the student wrote.",
  },
  {
    id: "chapter-3",
    number: 3,
    title: "Activities and Experience Acquired",
    guidance:
      "This is the main chapter. Give a structured account of the orientation, responsibilities, tools and equipment, and skills the student described, in a sensible order (by period, unit or type of work), expanding and professionalising the student's own words. Place any uploaded photographs where they fit. Where the student described little, describe what such a placement typically involves, clearly framed as general description; never invent specific tasks, tools, events, people or results the student did not mention.",
  },
  {
    id: "chapter-4",
    number: 4,
    title: "Challenges, Observations and Lessons Learnt",
    guidance:
      "Set out the challenges the student described and how they were handled, with observations and the lessons learnt. Expand the student's account professionally. Where none were given, discuss the challenges, observations and lessons that placements of this kind commonly bring, framed as general discussion; never present an invented incident or solution as the student's own.",
  },
  {
    id: "chapter-5",
    number: 5,
    title: "Summary, Conclusion and Recommendations",
    guidance:
      "Summarise the training, state the conclusion about its value, and give recommendations to the student's institution, the host organisation and the scheme's administrators, using the student's own recommendations first and sound general recommendations after them.",
  },
  {
    id: "references",
    number: null,
    title: "References",
    guidance:
      "List nothing yourself. Nothing is cited in this report, so write exactly: [Add references if required by your institution]",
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
