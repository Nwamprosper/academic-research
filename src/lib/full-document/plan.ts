/**
 * Plans a full document from its frozen template: which segments it has, in what order, what each one
 * writes or fits, which model route writes it and what share of the price it costs; and, from the
 * segments' states, what the runner does next. Pure and client-safe.
 *
 * Segments, in order: the preliminary pages (dedication and acknowledgement; the title page,
 * declaration and certification are laid out from the brief, the contents and lists are generated), each
 * body chapter (written, or fitted when the chapter is the student's own upload), the abstract (written
 * after the last chapter) and the consistency check. A chapter whose upload is missing stops the run
 * there: later chapters, the abstract and the check wait, so Chapter Five is written only once Chapters
 * Three and Four are in.
 */
import type { GenerationTask } from "@/lib/ai/models";
import { segmentShares, type FullDocumentAction } from "@/lib/billing/full-document-pricing";
import type { Chapter, ContentSource, FrontItem, ResolvedTemplate, Section } from "@/lib/templates/schema";
import { isHigherDegree } from "@/lib/work-types";
import { isChapteredWorkType, type SegmentKind, type SegmentStatus, type StudyType } from "./types";

export type PlannedSection = {
  id: string;
  title: string;
  hint?: string;
  requirement: "required" | "common" | "optional";
  wordRange?: [number, number];
  children: PlannedSection[];
};

export type SegmentRole = "prelims" | "chapter" | "abstract" | "consistency";

export type PlannedSegment = {
  key: string;
  order: number;
  kind: SegmentKind;
  role: SegmentRole;
  title: string;
  task: GenerationTask;
  /** Chapters only. */
  chapterId?: string;
  /** 1-based position among the body chapters. */
  number?: number;
  purpose?: string;
  /** Label printed at the top when the AI writes the chapter with no material from the student. */
  aiLabel?: string;
  /** Scaled word range used in the prompt. */
  wordRange: [number, number] | null;
  /** Template word range (unscaled), used for the price split. */
  templateWordRange: [number, number] | null;
  contentSource: ContentSource;
  /** Chapters the student uploads: what they are asked for and whether the run waits for it. */
  upload?: { prompt: string; blocking: boolean; formats: string[] };
  sections: PlannedSection[];
};

export type PlanOptions = {
  workType: string | null | undefined;
  studyType: StudyType;
  /** Testing only: scales word ranges. */
  lengthScale?: number;
};

const PRELIM_TYPES = new Set<FrontItem["type"]>(["dedication", "acknowledgement"]);

/** Whether a section applies to the study type (mixed studies take both quantitative and qualitative sections). */
export function appliesTo(section: Pick<Section, "applies_when">, studyType: StudyType): boolean {
  const types = section.applies_when?.study_type;
  if (!types?.length) return true;
  if (types.includes(studyType)) return true;
  return studyType === "mixed" && (types.includes("quantitative") || types.includes("qualitative"));
}

const scaleRange = (range: [number, number] | undefined, scale: number): [number, number] | undefined => {
  if (!range) return undefined;
  if (scale === 1) return range;
  const round = (n: number) => Math.max(50, Math.round((n * scale) / 50) * 50);
  return [round(range[0]), Math.max(round(range[0]), round(range[1]))];
};

function planSections(sections: Section[], studyType: StudyType, scale: number): PlannedSection[] {
  return sections
    .filter((s) => s.requirement !== "optional" && appliesTo(s, studyType))
    .map((s) => ({
      id: s.id,
      title: s.title,
      ...(s.content_hint ? { hint: s.content_hint } : {}),
      requirement: s.requirement ?? "required",
      ...(s.word_range ? { wordRange: scaleRange(s.word_range, scale) } : {}),
      children: planSections(s.children ?? [], studyType, scale),
    }));
}

/**
 * Route of a written chapter: the larger budgets ("full-chapter") for Chapters One and Two of every
 * chaptered type and for every chapter of a dissertation or thesis; the smaller ones for an
 * undergraduate's later chapters and for the sections of short papers.
 */
export function chapterTask(workType: string | null | undefined, number: number): GenerationTask {
  if (isHigherDegree(workType)) return "full-chapter";
  if (isChapteredWorkType(workType) && number <= 2) return "full-chapter";
  return "full-chapter-sonnet";
}

function chapterSegment(chapter: Chapter, index: number, options: PlanOptions, scale: number): PlannedSegment {
  const source = chapter.content_source ?? "ai_generated";
  const fit = source === "user_upload";
  const request = chapter.upload_request;
  return {
    key: `ch${index + 1}`,
    order: index + 1,
    kind: fit ? "fit_upload" : "write",
    role: "chapter",
    title: chapter.title,
    task: fit ? "full-fit-upload" : chapterTask(options.workType, index + 1),
    chapterId: chapter.id,
    number: index + 1,
    ...(chapter.purpose ? { purpose: chapter.purpose } : {}),
    ...(chapter.ai_label ? { aiLabel: chapter.ai_label } : {}),
    wordRange: scaleRange(chapter.word_range, scale) ?? null,
    templateWordRange: chapter.word_range ?? null,
    contentSource: source,
    ...(source !== "ai_generated"
      ? {
          upload: {
            prompt: request?.prompt ?? chapter.title,
            blocking: source === "user_upload" ? request?.blocking !== false : false,
            formats: request?.accepted_formats ?? ["docx", "pdf", "txt"],
          },
        }
      : {}),
    sections: planSections(chapter.sections, options.studyType, scale),
  };
}

/** Every segment of a document, in run order. Deterministic for a template and options. */
export function planSegments(template: ResolvedTemplate, options: PlanOptions): PlannedSegment[] {
  const scale = options.lengthScale && options.lengthScale > 0 && options.lengthScale <= 1 ? options.lengthScale : 1;
  const front = template.structure.front_matter;
  const chapters = template.structure.body.filter((c) => c.requirement !== "optional");
  const out: PlannedSegment[] = [];
  const base = { contentSource: "ai_generated" as const, sections: [], wordRange: null, templateWordRange: null };
  if (front.some((f) => PRELIM_TYPES.has(f.type))) {
    out.push({ ...base, key: "prelims", order: 0, kind: "write", role: "prelims", title: "Preliminary pages", task: "full-prelims" });
  }
  chapters.forEach((chapter, i) => out.push(chapterSegment(chapter, i, options, scale)));
  const abstract = front.find((f) => f.type === "abstract");
  if (abstract) {
    out.push({ ...base, key: "abstract", order: chapters.length + 1, kind: "write", role: "abstract", title: abstract.title ?? "Abstract", task: "full-abstract" });
  }
  out.push({ ...base, key: "consistency", order: chapters.length + 2, kind: "check", role: "consistency", title: "Consistency check", task: "full-consistency" });
  return out;
}

export function findPlanned(plan: PlannedSegment[], key: string): PlannedSegment | undefined {
  return plan.find((s) => s.key === key);
}

/** Coins of each segment (by key), summing exactly to `price`; weighted by the template's word ranges. */
export function planShares(action: FullDocumentAction, plan: PlannedSegment[], price: number): Map<string, number> {
  const shares = segmentShares(
    action,
    plan.map((s) => ({ key: s.key, kind: s.kind, wordRange: s.templateWordRange })),
    price,
  );
  return new Map(plan.map((s, i) => [s.key, shares[i]]));
}

export function chapterCount(plan: PlannedSegment[]): number {
  return plan.filter((s) => s.role === "chapter").length;
}

/**
 * Segments of a partial run: the preliminary pages and the first `upTo` body chapters (a Free-plan
 * preview writes Chapter One only; a paid student may choose "Chapters 1 to 3 only").
 */
export function previewKeys(plan: PlannedSegment[], upTo = 1): Set<string> {
  const chapters = new Set(
    plan
      .filter((s) => s.role === "chapter")
      .sort((a, b) => a.order - b.order)
      .slice(0, Math.max(1, upTo)),
  );
  return new Set(plan.filter((s) => s.role === "prelims" || chapters.has(s)).map((s) => s.key));
}

/** Coins of a partial run: the shares of `previewKeys` out of the full price (so continuing holds exactly the rest). */
export function previewPrice(action: FullDocumentAction, plan: PlannedSegment[], price: number, upTo = 1): number {
  const shares = planShares(action, plan, price);
  let sum = 0;
  for (const key of previewKeys(plan, upTo)) sum += shares.get(key) ?? 0;
  return sum;
}

/** Chapter uploads the student will be asked for (blocking ones), for the setup screen's step list. */
export function requiredUploads(plan: PlannedSegment[]): PlannedSegment[] {
  return plan.filter((s) => s.kind === "fit_upload" && s.upload?.blocking);
}

/* ---------------------------------------------------------------- ordering */

export type SegmentState = {
  key: string;
  order: number;
  kind: string;
  status: string;
  /** An attached chapter upload is ready (text extracted). */
  uploadReady: boolean;
};

export type NextStep =
  | { type: "run"; key: string }
  | { type: "wait"; status: Extract<SegmentStatus, "awaiting_upload" | "awaiting_approval">; key: string }
  | { type: "busy"; key: string }
  | { type: "failed"; key: string }
  /** Every segment before a locked one is finished: the preview is ready. */
  | { type: "preview"; key: string }
  | { type: "done" };

/**
 * What happens next, strictly in order: the first unfinished segment decides. A fitted chapter runs only
 * once its upload is ready, otherwise the document waits for it (and so does everything after it); a
 * chapter waiting for approval holds the rest back the same way.
 */
export function nextStep(segments: SegmentState[]): NextStep {
  for (const s of [...segments].sort((a, b) => a.order - b.order)) {
    switch (s.status) {
      case "complete":
        continue;
      case "failed":
        return { type: "failed", key: s.key };
      case "writing":
        return { type: "busy", key: s.key };
      case "awaiting_approval":
        return { type: "wait", status: "awaiting_approval", key: s.key };
      case "locked":
        return { type: "preview", key: s.key };
      default:
        if (s.kind === "fit_upload" && !s.uploadReady) return { type: "wait", status: "awaiting_upload", key: s.key };
        return { type: "run", key: s.key };
    }
  }
  return { type: "done" };
}

/** Most words one chapter call is asked for (within the route's output cap); longer chapters are batched. */
export const BATCH_MAX_WORDS = 6000;

/**
 * Splits a chapter's sections into batches that fit one call each, keeping order. Each section's share of
 * the chapter's words is its own range when given, else an even split. One batch when it all fits.
 */
export function sectionBatches(segment: Pick<PlannedSegment, "sections" | "wordRange">, maxWords = BATCH_MAX_WORDS): { sections: PlannedSection[]; words: [number, number] }[] {
  const range = segment.wordRange;
  const sections = segment.sections;
  if (!range || !sections.length || range[1] <= maxWords) return [{ sections, words: range ?? [0, 0] }];
  const evenLow = range[0] / sections.length;
  const evenHigh = range[1] / sections.length;
  const batches: { sections: PlannedSection[]; words: [number, number] }[] = [];
  let current: PlannedSection[] = [];
  let low = 0;
  let high = 0;
  for (const s of sections) {
    const [sLow, sHigh] = s.wordRange ?? [evenLow, evenHigh];
    if (current.length && high + sHigh > maxWords) {
      batches.push({ sections: current, words: [Math.round(low), Math.round(high)] });
      current = [];
      low = high = 0;
    }
    current.push(s);
    low += sLow;
    high += sHigh;
  }
  if (current.length) batches.push({ sections: current, words: [Math.round(low), Math.round(high)] });
  return batches;
}
