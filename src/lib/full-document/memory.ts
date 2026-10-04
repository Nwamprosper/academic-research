/**
 * Project memory: the facts later segments must stay consistent with (aim, objectives, research
 * questions, hypotheses, variables, key terms, method facts from Chapter Three, key findings from Chapter
 * Four, sources cited). Extracted after each chapter (task `full-memory`) and merged cumulatively; every
 * chapter prompt receives the running memory. Pure and client-safe.
 */
import { z } from "zod";

const item = z.string().trim().min(1).max(600);
const items = (max: number) => z.array(item).max(max);

export const memorySchema = z.object({
  aim: z.string().trim().max(600),
  objectives: items(15),
  research_questions: items(15),
  hypotheses: items(15),
  study_type: z.string().trim().max(40),
  variables: items(30),
  key_terms: items(40),
  method_facts: items(40),
  key_findings: items(40),
  citations_used: items(60),
});
export type ProjectMemory = z.infer<typeof memorySchema>;

/** What the extractor returns: every field optional, unknown keys dropped. */
export const memoryOutputSchema = memorySchema.partial();

export const MEMORY_FIELDS = [
  "aim",
  "objectives",
  "research_questions",
  "hypotheses",
  "study_type",
  "variables",
  "key_terms",
  "method_facts",
  "key_findings",
  "citations_used",
] as const satisfies readonly (keyof ProjectMemory)[];

type ListField = Exclude<keyof ProjectMemory, "aim" | "study_type">;
const LIST_FIELDS: ListField[] = ["objectives", "research_questions", "hypotheses", "variables", "key_terms", "method_facts", "key_findings", "citations_used"];
const LIST_MAX: Record<ListField, number> = {
  objectives: 15,
  research_questions: 15,
  hypotheses: 15,
  variables: 30,
  key_terms: 40,
  method_facts: 40,
  key_findings: 40,
  citations_used: 60,
};

export function emptyMemory(): ProjectMemory {
  return {
    aim: "",
    objectives: [],
    research_questions: [],
    hypotheses: [],
    study_type: "",
    variables: [],
    key_terms: [],
    method_facts: [],
    key_findings: [],
    citations_used: [],
  };
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function mergeList(prev: string[], next: string[] | undefined, max: number): string[] {
  const out = [...prev];
  const seen = new Set(prev.map(norm));
  for (const value of next ?? []) {
    const text = value.trim().slice(0, 600);
    const key = norm(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.slice(0, max);
}

/**
 * Adds a segment's facts to the running memory. Lists are appended without duplicates (case and
 * punctuation ignored); the aim and study type are set once and kept, so a later chapter cannot quietly
 * change what Chapter One stated.
 */
export function mergeMemory(prev: ProjectMemory, next: Partial<ProjectMemory> | null | undefined): ProjectMemory {
  if (!next) return prev;
  const out: ProjectMemory = { ...prev };
  if (!out.aim && next.aim?.trim()) out.aim = next.aim.trim().slice(0, 600);
  if (!out.study_type && next.study_type?.trim()) out.study_type = next.study_type.trim().slice(0, 40);
  for (const field of LIST_FIELDS) out[field] = mergeList(prev[field], next[field], LIST_MAX[field]);
  return out;
}

/** Stored memory (any shape) as a complete memory; unknown or invalid parts are dropped. */
export function readMemory(value: unknown): ProjectMemory {
  if (!value || typeof value !== "object") return emptyMemory();
  const raw = value as Record<string, unknown>;
  const out = emptyMemory();
  if (typeof raw.aim === "string") out.aim = raw.aim.slice(0, 600);
  if (typeof raw.study_type === "string") out.study_type = raw.study_type.slice(0, 40);
  for (const field of LIST_FIELDS) {
    const list = raw[field];
    if (Array.isArray(list)) out[field] = mergeList([], list.filter((v): v is string => typeof v === "string"), LIST_MAX[field]);
  }
  return out;
}

/** The extractor's JSON (tolerating a code fence or text around it); null when it is not usable. */
export function parseMemoryOutput(text: string): Partial<ProjectMemory> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let json: unknown;
  try {
    json = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!json || typeof json !== "object") return null;
  // Over-long lists are trimmed rather than rejected.
  const trimmed = Object.fromEntries(
    Object.entries(json as Record<string, unknown>).map(([k, v]) => [
      k,
      Array.isArray(v)
        ? v
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .map((x) => x.slice(0, 600))
            .slice(0, LIST_MAX[k as ListField] ?? 0)
        : typeof v === "string"
          ? v.slice(0, k === "study_type" ? 40 : 600)
          : v,
    ]),
  );
  const known = Object.fromEntries(Object.entries(trimmed).filter(([k]) => (MEMORY_FIELDS as readonly string[]).includes(k)));
  const parsed = memoryOutputSchema.safeParse(known);
  if (!parsed.success) return null;
  return parsed.data;
}

/** Seed memory from the setup: what the student confirmed before anything was written. */
export function seedMemory(setup: { studyType: string; researchQuestions: string[]; hypotheses: string[] }): ProjectMemory {
  return mergeMemory(emptyMemory(), {
    study_type: setup.studyType,
    research_questions: setup.researchQuestions,
    hypotheses: setup.hypotheses,
  });
}

/** Memory as a compact block for a prompt (empty fields left out). */
export function memoryBlock(memory: ProjectMemory): string {
  const lines: string[] = [];
  for (const field of MEMORY_FIELDS) {
    const value = memory[field];
    if (Array.isArray(value)) {
      if (value.length) lines.push(`${field}:\n${value.map((v) => `  - ${v.replace(/[<>]/g, "")}`).join("\n")}`);
    } else if (value) {
      lines.push(`${field}: ${value.replace(/[<>]/g, "")}`);
    }
  }
  return lines.length ? lines.join("\n") : "(nothing recorded yet)";
}
