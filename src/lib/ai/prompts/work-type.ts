import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { normaliseWorkType, type WorkType } from "@/lib/work-types";
import type { GenerationTask } from "../models";

/** Tasks whose level, depth, structure and tone follow the project's work type. */
export const WORK_TYPE_TASKS = new Set<GenerationTask>([
  "lit-review",
  "background",
  "qa",
  "paper-summary-basic",
  "paper-summary-detailed",
  "paper-summary-academic",
]);

/**
 * Level guidance per work type. "general" adds nothing, so existing behaviour (and cached summaries) stay
 * unchanged for projects without a specific type. Guidance never relaxes grounding or citation rules.
 */
export const WORK_TYPE_GUIDANCE: Record<WorkType, string> = {
  general: "",
  "nd-project":
    "Level: ND (National Diploma) project. Use clear, accessible academic English, short paragraphs and plain explanations of technical terms. Keep the structure simple and practical; prefer description and explanation over deep critique.",
  "undergraduate-project":
    "Level: undergraduate final-year project (BSc / HND). Use formal academic English with clear definitions of key concepts. Combine description with some comparison and evaluation of studies, organised under clear headings.",
  "masters-dissertation":
    "Level: Master's dissertation. Write critically and analytically: compare and evaluate studies, discuss methods and their limitations, and connect findings to theory. Expect greater depth and a well-argued synthesis.",
  "phd-thesis":
    "Level: PhD thesis. Write at doctoral depth: rigorous critical synthesis, explicit theoretical and methodological debate, careful positioning of contributions and precise identification of gaps. Use a scholarly register throughout.",
  "research-proposal":
    "Purpose: research proposal. Keep the writing forward-looking and concise; emphasise the problem, the gap in existing studies and why the proposed study is needed. Avoid reporting results for the proposed study.",
  "seminar-paper":
    "Purpose: seminar paper. Keep the scope focused and the argument easy to follow when presented; use clear headings and a moderate length with a brief conclusion.",
  "term-paper":
    "Purpose: term paper or essay. Build a clear argument with an introduction, well-linked body paragraphs and a conclusion; moderate depth, formal tone, limited headings.",
  "literature-review":
    "Purpose: standalone literature review. Give a thorough, thematic synthesis with explicit comparison of studies, methodological appraisal and clearly stated gaps.",
  "journal-article":
    "Purpose: journal article or manuscript. Write concisely in a publication register: tight paragraphs, precise claims, careful hedging and no padding; follow the conventions of a peer-reviewed article.",
  "grant-proposal":
    "Purpose: grant proposal. Make the case to a funder: the problem and need, aims and objectives, approach, expected outcomes and why the team can deliver. Persuasive but evidence-based; cite supplied sources for every claim of need or impact, and never invent budgets, timelines or preliminary results.",
  "conference-paper":
    "Purpose: conference paper. Lead with the contribution, keep every section short and within a tight page limit, and close with clear implications; publication register, no padding.",
  "technical-report":
    "Purpose: technical report. Write from the user's own records and materials: state the objective, what was done, the findings and practical recommendations. Use clear headings, precise technical language and no invented results.",
  "case-study":
    "Purpose: case study report. Present the case faithfully from the user's materials, analyse it against relevant concepts, and draw out lessons and recommendations. Never invent facts about the case.",
  "capstone-project":
    "Purpose: capstone project. Report an applied project from the student's own work: the problem, what was built or done, how it was evaluated and what was learned, at undergraduate level.",
  "institution-document":
    "Purpose: an institution-specific academic document. Follow the institution's guideline or sample exactly for structure, headings and tone; where it is silent, use formal academic conventions.",
  "it-report":
    "Purpose: industrial training (IT / SIWES) report. Keep explanations practical and tied to workplace practice.",
  presentation: "Purpose: material for a presentation. Keep points short and clear.",
};

/** The work-type block for a request ("" for general or tasks that ignore it). */
export function buildWorkTypeBlock(workType: string | null | undefined, task: GenerationTask): string {
  if (!WORK_TYPE_TASKS.has(task)) return "";
  const type = normaliseWorkType(workType);
  const guidance = WORK_TYPE_GUIDANCE[type];
  if (!guidance) return "";
  return `<work_type>\nThe user is working on: ${WORK_TYPE_COPY.labels[type]}.\n${guidance}\nAdapt level, depth, structure and tone to this; every grounding and citation rule still applies.\n</work_type>`;
}
