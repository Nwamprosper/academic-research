import type { Brief } from "@/lib/brief/schema";
import { figuresBlock, figuresForReport, type PromptFigure } from "@/lib/figures/prompt";
import { chapterHeading, IT_REPORT_CHAPTERS, NO_REFERENCES_PLACEHOLDER, type ReportChapter } from "@/lib/it-report/chapters";
import type { BuiltContext } from "@/lib/rag/context";
import type { GenerationTask } from "../models";
import type { ChatMessage, OutputSchema } from "../types";
import { BRIEF_TASKS, buildBriefSection, buildInstructionsBlock, INSTRUCTION_TASKS } from "./brief";
import { presentationOutputSchema } from "@/lib/presentation/schema";
import {
  academicSummarySchema,
  citationCheckSchema,
  detailedSummarySchema,
  extractedFieldsSchema,
  queryRewriteSchema,
  topicLabelSchema,
} from "./schemas";
import { PROMPT_VERSION } from "./shared";
import { TASK_PROMPTS } from "./tasks";
import { buildWorkTypeBlock } from "./work-type";

export { PROMPT_VERSION, NOT_REPORTED } from "./shared";
export { BRIEF_TASKS, INSTRUCTION_TASKS, MAX_INSTRUCTIONS_LENGTH, placeholderFor } from "./brief";
export { buildWorkTypeBlock, WORK_TYPE_GUIDANCE, WORK_TYPE_TASKS } from "./work-type";
export * from "./schemas";

export const TASK_SCHEMAS: Partial<Record<GenerationTask, OutputSchema<unknown>>> = {
  "paper-summary-detailed": { name: "detailed_summary", schema: detailedSummarySchema },
  "paper-summary-academic": { name: "academic_summary", schema: academicSummarySchema },
  "extract-fields": { name: "extracted_fields", schema: extractedFieldsSchema },
  "validate-citations": { name: "citation_check", schema: citationCheckSchema },
  "query-rewrite": { name: "query_rewrite", schema: queryRewriteSchema },
  "topic-label": { name: "topic_label", schema: topicLabelSchema },
  presentation: { name: "presentation", schema: presentationOutputSchema },
};

/** Tasks that must be grounded in a sources block. */
export const GROUNDED_TASKS = new Set<GenerationTask>([
  "paper-summary-basic",
  "paper-summary-detailed",
  "paper-summary-academic",
  "extract-fields",
  "qa",
  "edit",
  "validate-citations",
  "lit-review",
  "background",
  "discussion",
  "results-interpretation",
  "gap-analysis",
  "it-report",
  "presentation",
]);

export type PromptInput = {
  context?: BuiltContext;
  /** Project research topic. */
  topic?: string;
  /** Q&A question, or free text for query-rewrite / topic-label. */
  question?: string;
  /** Edit: the current grounded draft (with source labels) and the instruction. */
  draft?: string;
  instruction?: string;
  /** validate-citations: claims with the labels they cite. */
  claims?: { id: string; sentence: string }[];
  /** discussion / results-interpretation: the user's own results (text, table, or CSV extract). */
  presentResults?: string;
  /** Earlier turns for follow-up Q&A. */
  history?: ChatMessage[];
  /** Literature review: the shorter version included in the Free plan. */
  short?: boolean;
  /** The project's confirmed brief; used only by `BRIEF_TASKS`. */
  brief?: Brief | null;
  /** Optional per-request instructions; used only by `INSTRUCTION_TASKS`. */
  instructions?: string | null;
  /** IT report: chapter structure (defaults to `IT_REPORT_CHAPTERS`). */
  chapters?: ReportChapter[];
  /** Edit of one chapter: the whole report (raw, with labels), for consistency only. */
  report?: string;
  /** `Project.projectType`; adapts level and tone for `WORK_TYPE_TASKS`. */
  workType?: string | null;
  /** Presentation: the title the user gave (may be empty) and the slide count to aim for. */
  presentation?: { title: string; slides?: string; outline?: string };
  /** IT report: the project's usable uploaded figures. */
  figures?: PromptFigure[];
};

export type BuiltPrompt = {
  task: GenerationTask;
  system: string;
  /** Per-project system block (the brief), cached separately from `system`. */
  systemData?: string;
  context?: string;
  messages: ChatMessage[];
  schema?: OutputSchema<unknown>;
  promptVersion: string;
};

function tag(name: string, body: string): string {
  return `<${name}>\n${body.trim()}\n</${name}>`;
}

function stripTags(text: string, names: string[]): string {
  return names.reduce((out, name) => out.replace(new RegExp(`</?${name}>`, "gi"), ""), text);
}

function itReportRequest(input: PromptInput): string {
  const chapters = input.chapters?.length ? input.chapters : IT_REPORT_CHAPTERS;
  const files = input.context?.files.filter((f) => f.chunkCount > 0).length ?? 0;
  const papers = input.context?.papers.filter((p) => p.chunkCount > 0).length ?? 0;
  const list = chapters.map((c) => `${chapterHeading(c)}\n${c.guidance}`).join("\n\n");
  const partial = chapters.some((c) => c.number != null) && IT_REPORT_CHAPTERS.some((c) => c.number != null && !chapters.some((k) => k.id === c.id));
  const figures = figuresForReport(input.figures ?? [], chapters.flatMap((c) => (c.number != null ? [c.number] : [])));
  return [
    partial
      ? "Write only the opening part of the industrial training report: exactly these chapters, in this order, using each heading line exactly as shown. Do not write any other chapter or refer to later chapters by content."
      : "Write the industrial training report with exactly these chapters, in this order, using each heading line exactly as shown:",
    list,
    `Inside each numbered chapter, use ### section headings numbered by chapter (### 3.1 Work in the maintenance unit) and #### for subsections (#### 3.1.1 Routine checks). Write a table caption on its own line just before the table (Table 3.1: …) and a figure caption on its own line (Figure 3.1: …)${
      figures.assigned.length + figures.optional.length ? "; for the uploaded figures listed in <figures>, follow the rules there instead" : ""
    }.`,
    figuresBlock(figures.assigned, figures.optional, "report"),
    `Available sources: ${files} uploaded ${files === 1 ? "file" : "files"} with text and ${papers} selected ${papers === 1 ? "paper" : "papers"} with text.${
      files + papers === 0 ? ` Nothing may be cited, so the References chapter must say exactly: ${NO_REFERENCES_PLACEHOLDER}` : ""
    }`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function request(task: GenerationTask, input: PromptInput): string {
  const topic = input.topic?.trim();
  const papers = input.context?.papers.length ?? 0;
  switch (task) {
    case "paper-summary-basic":
    case "paper-summary-detailed":
    case "paper-summary-academic":
    case "extract-fields":
      return papers === 0 && input.context?.files.length
        ? "Work from the uploaded document in the sources above (an unpublished document supplied by the user, not a published study)."
        : "Work from the paper in the sources above.";
    case "qa":
      return tag("question", input.question ?? "");
    case "edit":
      return [
        input.report ? tag("report", stripTags(input.report, ["report", "draft", "instruction"])) : "",
        input.report ? "Revise only the chapter in <draft>; the <report> block is context and must not be returned." : "",
        tag("draft", input.draft ?? ""),
        tag("instruction", stripTags(input.instruction ?? "", ["instruction"])),
      ]
        .filter(Boolean)
        .join("\n\n");
    case "it-report":
      return itReportRequest(input);
    case "validate-citations":
      return tag("claims", (input.claims ?? []).map((c) => `${c.id}: ${c.sentence}`).join("\n"));
    case "lit-review":
      return [
        `Write the literature review of the ${papers} selected papers${topic ? ` for the topic: ${topic}` : ""}.`,
        input.short ? "Keep it concise: about 1,200 words in total, covering the main themes only." : "",
      ]
        .filter(Boolean)
        .join("\n");
    case "background":
      return `Write the background of the study for the research topic: ${topic ?? "(not given)"}.`;
    case "discussion":
    case "results-interpretation":
      return [
        topic ? `Research topic: ${topic}` : "",
        input.presentResults ? tag("present_results", input.presentResults) : "No results were supplied.",
      ]
        .filter(Boolean)
        .join("\n\n");
    case "gap-analysis":
      return `Identify research gaps across the selected papers${topic ? ` for the topic: ${topic}` : ""}.`;
    case "query-rewrite":
    case "topic-label":
      return input.question ?? topic ?? "";
    // Full documents build their own requests (src/lib/full-document/prompts.ts).
    case "full-prelims":
    case "full-chapter":
    case "full-chapter-sonnet":
    case "full-fit-upload":
    case "full-abstract":
    case "full-memory":
    case "full-consistency":
      return input.question ?? "";
    case "image-read":
      return "Transcribe and describe the attached image.";
    case "correction-read":
      return "Read the attached marked page.";
    case "figure-caption":
      return "Suggest a caption for the attached figure.";
    case "chat-support":
      return "";
    case "format-guide":
      return "Return the JSON diff for the formatting and structure this document requires.";
    case "presentation": {
      const files = input.context?.files.filter((f) => f.chunkCount > 0).length ?? 0;
      const title = input.presentation?.title.replace(/[<>]/g, "").trim();
      return [
        `Build the content slides of a presentation from the ${files} uploaded ${files === 1 ? "document" : "documents"} in the sources above.`,
        title ? `Presentation title given by the user: ${title}` : "No title was given: derive a short, accurate title from the document.",
        `Number of content slides: ${input.presentation?.slides || "7 to 9, so that the whole presentation has 10 to 12 slides"} (the title, source and closing slides are added separately). If the instructions ask for a different number of slides or a time limit, follow them.`,
        input.presentation?.outline
          ? `The document is long, so only selected passages are given. Its section headings, in order, are:\n<document_outline>\n${input.presentation.outline.replace(/[<>]/g, "")}\n</document_outline>\nFollow this structure, using only the passages given.`
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
  }
}

/** Assembles system prompt, cacheable sources block, messages and schema for `generate()`. */
export function buildPrompt(task: GenerationTask, input: PromptInput = {}): BuiltPrompt {
  if (GROUNDED_TASKS.has(task) && !input.context) {
    throw new Error(`Task ${task} needs a sources context`);
  }
  const instructions = INSTRUCTION_TASKS.has(task) ? input.instructions?.trim() : "";
  const content = [request(task, input), buildWorkTypeBlock(input.workType, task), instructions ? buildInstructionsBlock(instructions) : ""]
    .filter(Boolean)
    .join("\n\n");
  const messages: ChatMessage[] = [...(input.history ?? []), { role: "user", content }];
  const systemData = input.brief && BRIEF_TASKS.has(task) ? buildBriefSection(input.brief) : undefined;
  return {
    task,
    system: TASK_PROMPTS[task],
    ...(systemData ? { systemData } : {}),
    context: input.context?.text,
    messages,
    schema: TASK_SCHEMAS[task],
    promptVersion: PROMPT_VERSION,
  };
}

/** Cache key for reusable outputs such as a paper summary in a given format. */
export function outputCacheKey(parts: { task: GenerationTask; model: string; paperIds: string[] }): string {
  return [parts.task, parts.model, PROMPT_VERSION, [...parts.paperIds].sort().join(",")].join("|");
}
