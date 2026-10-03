import type { GenerationTask } from "@/lib/ai/models";
import type { ContextChunk } from "./types";

/**
 * Vector search over stored chunks, restricted to `paperIds`, ordered by similarity
 * (cosine, higher = closer). Implemented by the DB layer; see SCHEMA_PROPOSAL.md.
 */
export type VectorSearchFn = (args: {
  embedding: number[];
  paperIds: string[];
  limit: number;
}) => Promise<ContextChunk[]>;

export type RetrieveInput = {
  query: string;
  paperIds: string[];
  search: VectorSearchFn;
  embedQuery: (text: string) => Promise<number[]>;
  /** Total chunks to return (default 24). */
  topK?: number;
  /** Max chunks from one paper so a long paper cannot dominate (default 6). */
  perPaperCap?: number;
  /** Ensure at least this many chunks per paper when the paper has any (default 1). */
  minPerPaper?: number;
  /** Hits below this similarity are dropped unless needed for `minPerPaper` (default 0.2). */
  minScore?: number;
};

export type RetrieveResult = {
  chunks: ContextChunk[];
  /** Papers with no retrievable text at all (not ingested, or no abstract). */
  papersWithoutChunks: string[];
  /** True when no hit cleared `minScore`: callers should hedge or refuse. */
  lowRelevance: boolean;
};

const TASK_INTENT: Record<GenerationTask, string> = {
  "paper-summary-basic": "main aim, method and key findings",
  "paper-summary-detailed": "objective, research problem, methodology, sample, findings, statistics, conclusions, limitations and recommendations",
  "paper-summary-academic": "introduction, problem, objectives, method, results, discussion and conclusion",
  "extract-fields": "methodology, sample, findings and statistics",
  qa: "",
  edit: "",
  "validate-citations": "",
  "lit-review": "findings, themes, methods, agreements, disagreements, limitations and research gaps",
  background: "context, prevalence, prior findings, theoretical framing and the problem addressed",
  discussion: "findings, explanations, comparisons with other studies and implications",
  "results-interpretation": "findings, effect sizes, explanations and comparable results",
  "gap-analysis": "limitations, future research, unexplored populations, contexts and methods",
  "query-rewrite": "",
  "topic-label": "",
};

/** Retrieval query = topic (or question) + what the task needs from each paper. */
export function buildRetrievalQuery(task: GenerationTask, topic: string, question?: string): string {
  const intent = TASK_INTENT[task];
  return [question?.trim(), topic.trim(), intent].filter(Boolean).join(" — ");
}

/**
 * Embeds the query, over-fetches from vector search, then enforces the per-paper cap and a
 * minimum per paper (with a targeted follow-up search for papers that got nothing).
 */
export async function retrieveChunks(input: RetrieveInput): Promise<RetrieveResult> {
  const topK = input.topK ?? 24;
  const perPaperCap = input.perPaperCap ?? 6;
  const minPerPaper = input.minPerPaper ?? 1;
  const minScore = input.minScore ?? 0.2;
  const paperIds = [...new Set(input.paperIds)];
  if (!paperIds.length) return { chunks: [], papersWithoutChunks: [], lowRelevance: true };

  const embedding = await input.embedQuery(input.query);
  const hits = await input.search({ embedding, paperIds, limit: Math.max(topK * 3, perPaperCap * paperIds.length) });

  const allowed = new Set(paperIds);
  const seen = new Set<string>();
  const perPaper = new Map<string, ContextChunk[]>();
  for (const hit of [...hits].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))) {
    if (!allowed.has(hit.paperId)) continue;
    const key = `${hit.paperId}:${hit.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = perPaper.get(hit.paperId) ?? [];
    list.push(hit);
    perPaper.set(hit.paperId, list);
  }

  const missing = paperIds.filter((id) => (perPaper.get(id)?.length ?? 0) < minPerPaper);
  for (const paperId of missing) {
    const extra = await input.search({ embedding, paperIds: [paperId], limit: minPerPaper });
    const list = perPaper.get(paperId) ?? [];
    for (const hit of extra) {
      const key = `${hit.paperId}:${hit.index}`;
      if (hit.paperId !== paperId || seen.has(key)) continue;
      seen.add(key);
      list.push(hit);
    }
    if (list.length) perPaper.set(paperId, list);
  }

  const guaranteed: ContextChunk[] = [];
  const optional: ContextChunk[] = [];
  for (const list of perPaper.values()) {
    list.slice(0, perPaperCap).forEach((chunk, i) => {
      if (i < minPerPaper) guaranteed.push(chunk);
      else if ((chunk.score ?? 0) >= minScore) optional.push(chunk);
    });
  }
  optional.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const chunks = [...guaranteed, ...optional.slice(0, Math.max(0, topK - guaranteed.length))];

  return {
    chunks,
    papersWithoutChunks: paperIds.filter((id) => !perPaper.get(id)?.length),
    lowRelevance: !chunks.some((c) => (c.score ?? 0) >= minScore),
  };
}
