import type { BuiltContext } from "@/lib/rag/context";
import type { GenerationTask } from "../models";
import type { ChatMessage, OutputSchema } from "../types";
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

export { PROMPT_VERSION, NOT_REPORTED } from "./shared";
export * from "./schemas";

export const TASK_SCHEMAS: Partial<Record<GenerationTask, OutputSchema<unknown>>> = {
  "paper-summary-detailed": { name: "detailed_summary", schema: detailedSummarySchema },
  "paper-summary-academic": { name: "academic_summary", schema: academicSummarySchema },
  "extract-fields": { name: "extracted_fields", schema: extractedFieldsSchema },
  "validate-citations": { name: "citation_check", schema: citationCheckSchema },
  "query-rewrite": { name: "query_rewrite", schema: queryRewriteSchema },
  "topic-label": { name: "topic_label", schema: topicLabelSchema },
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
};

export type BuiltPrompt = {
  task: GenerationTask;
  system: string;
  context?: string;
  messages: ChatMessage[];
  schema?: OutputSchema<unknown>;
  promptVersion: string;
};

function tag(name: string, body: string): string {
  return `<${name}>\n${body.trim()}\n</${name}>`;
}

function request(task: GenerationTask, input: PromptInput): string {
  const topic = input.topic?.trim();
  const papers = input.context?.papers.length ?? 0;
  switch (task) {
    case "paper-summary-basic":
    case "paper-summary-detailed":
    case "paper-summary-academic":
    case "extract-fields":
      return "Work from the paper in the sources above.";
    case "qa":
      return tag("question", input.question ?? "");
    case "edit":
      return [tag("draft", input.draft ?? ""), tag("instruction", input.instruction ?? "")].join("\n\n");
    case "validate-citations":
      return tag("claims", (input.claims ?? []).map((c) => `${c.id}: ${c.sentence}`).join("\n"));
    case "lit-review":
      return `Write the literature review of the ${papers} selected papers${topic ? ` for the topic: ${topic}` : ""}.`;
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
  }
}

/** Assembles system prompt, cacheable sources block, messages and schema for `generate()`. */
export function buildPrompt(task: GenerationTask, input: PromptInput = {}): BuiltPrompt {
  if (GROUNDED_TASKS.has(task) && !input.context) {
    throw new Error(`Task ${task} needs a sources context`);
  }
  const messages: ChatMessage[] = [...(input.history ?? []), { role: "user", content: request(task, input) }];
  return {
    task,
    system: TASK_PROMPTS[task],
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
