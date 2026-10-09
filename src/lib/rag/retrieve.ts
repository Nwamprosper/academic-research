import type { GenerationTask } from "@/lib/ai/models";
import type { ContextChunk } from "./types";

/** What to look for: the user's focus (question, title, topic) and what the task needs from each source. */
export type RetrievalQuery = { focus: string; intent?: string };

/**
 * Postgres full-text query as two OR-ed lexeme lists (`to_tsquery` syntax, letters and digits only):
 * `primary` from the focus (weighted higher), `secondary` from the task intent. Empty string = no terms.
 */
export type LexicalQuery = { primary: string; secondary: string };

/**
 * Full-text search over stored chunks, restricted to `paperIds` (paper ids and `file:<id>` keys), ordered
 * by rank. Only matching chunks are returned; `score` is a normalised rank in [0, 1).
 */
export type LexicalSearchFn = (args: { query: LexicalQuery; paperIds: string[]; limit: number }) => Promise<ContextChunk[]>;

/** The first `perPaper` chunks of each source (abstract / introduction first, then document order). */
export type LeadChunksFn = (args: { paperIds: string[]; perPaper: number }) => Promise<ContextChunk[]>;

/** Vector search (cosine, higher = closer) over chunks that have embeddings. */
export type VectorSearchFn = (args: {
  embedding: number[];
  paperIds: string[];
  limit: number;
}) => Promise<ContextChunk[]>;

/** Full-text search and lead chunks always; vectors only when embeddings are configured. */
export type RetrievalBackend = {
  lexicalSearch: LexicalSearchFn;
  leadChunks: LeadChunksFn;
  vector?: { search: VectorSearchFn; embedQuery: (text: string) => Promise<number[]> };
};

export type RetrieveInput = {
  query: RetrievalQuery;
  paperIds: string[];
  backend: RetrievalBackend;
  /** Total chunks to return (default 24). */
  topK?: number;
  /** Max chunks from one paper so a long paper cannot dominate (default 6). */
  perPaperCap?: number;
  /** Ensure at least this many chunks per paper when the paper has any (default 1). */
  minPerPaper?: number;
  /** Top each paper up to this many chunks with its lead chunks, relevant or not (default `minPerPaper`). */
  fillPerPaper?: number;
  /** Vector hits below this cosine similarity do not count as relevant (default 0.2). */
  minScore?: number;
};

export type RetrieveResult = {
  chunks: ContextChunk[];
  /** Papers with no retrievable text at all (not ingested, or no abstract). */
  papersWithoutChunks: string[];
  /** True when nothing matched the query: callers should hedge or refuse. */
  lowRelevance: boolean;
};

const TASK_INTENT: Record<GenerationTask, string> = {
  "paper-summary-basic": "main aim, method and key findings",
  "paper-summary-detailed": "objective, research problem, methodology, sample, findings, statistics, conclusions, limitations and recommendations",
  "paper-summary-academic": "introduction, problem, objectives, method, results, discussion and conclusion",
  "extract-fields": "methodology, sample, findings and statistics",
  "format-guide": "",
  qa: "",
  edit: "",
  "validate-citations": "",
  "lit-review": "findings, themes, methods, agreements, disagreements, limitations and research gaps",
  background: "context, prevalence, prior findings, theoretical framing and the problem addressed",
  discussion: "findings, explanations, comparisons with other studies and implications",
  "results-interpretation": "findings, effect sizes, explanations and comparable results",
  "gap-analysis": "limitations, future research, unexplored populations, contexts and methods",
  "it-report": "training activities, tasks performed, organisation, equipment, procedures, skills and challenges",
  presentation: "introduction, aims, methods, main points, results, conclusions and recommendations",
  "full-prelims": "",
  "full-chapter": "background, theory, concepts, prior findings, methods and gaps",
  "full-chapter-sonnet": "findings, implications, conclusions, limitations and recommendations",
  "full-fit-upload": "",
  "full-abstract": "",
  "full-memory": "",
  "full-consistency": "",
  "query-rewrite": "",
  "topic-label": "",
  "image-read": "",
  "correction-read": "",
  "figure-caption": "",
  "chat-support": "",
};

/** Retrieval query = question (or IT report focus) + project title + topic, and what the task needs. */
export function buildRetrievalQuery(task: GenerationTask, topic: string, question?: string, title?: string): RetrievalQuery {
  const parts: string[] = [];
  for (const part of [question, title, topic]) {
    const value = part?.trim();
    if (value && !parts.some((p) => p.toLowerCase() === value.toLowerCase())) parts.push(value);
  }
  const intent = TASK_INTENT[task];
  return intent ? { focus: parts.join(" — "), intent } : { focus: parts.join(" — ") };
}

/** Single text for embedding the query. */
export function queryText(query: RetrievalQuery): string {
  return [query.focus.trim(), query.intent?.trim()].filter(Boolean).join(" — ");
}

const STOPWORDS = new Set(
  (
    "about above after again against all also among and any are because been before being below between both but can " +
    "could did does doing down during each few for from further had has have having her here hers him his how into its " +
    "itself just more most not now off once only other our ours out over own same she should some such than that the " +
    "their theirs them then there these they this those through too under until upon very was were what when where " +
    "which while who whom why will with within without would you your yours using use used based study studies " +
    "towards toward"
  ).split(" "),
);

const MAX_PRIMARY_TERMS = 24;
const MAX_SECONDARY_TERMS = 16;

/** Lower-cased, de-duplicated search terms: letters (with diacritics) and digits only, so they are safe inside `to_tsquery`. */
export function searchTerms(text: string | undefined, max: number, exclude: Set<string> = new Set()): string[] {
  const terms: string[] = [];
  for (const match of (text ?? "").toLowerCase().matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const term = match[0];
    const keep = /^\p{N}+$/u.test(term) ? term.length >= 2 : term.length >= 3;
    if (!keep || STOPWORDS.has(term) || exclude.has(term) || terms.includes(term)) continue;
    terms.push(term);
    if (terms.length >= max) break;
  }
  return terms;
}

/**
 * Terms are OR-ed: `plainto_tsquery` / `websearch_to_tsquery` would AND every word of the topic and
 * intent together and match almost nothing. Ranking rewards chunks that match more (and focus) terms.
 */
export function buildLexicalQuery(query: RetrievalQuery): LexicalQuery {
  const primary = searchTerms(query.focus, MAX_PRIMARY_TERMS);
  const secondary = searchTerms(query.intent, MAX_SECONDARY_TERMS, new Set(primary));
  return { primary: primary.join(" | "), secondary: secondary.join(" | ") };
}

const RRF_K = 60;

const keyOf = (chunk: ContextChunk) => `${chunk.paperId}:${chunk.index}`;

/** Reciprocal rank fusion of ranked lists; each list is assumed sorted best first. */
export function fuseRankings(lists: ContextChunk[][]): ContextChunk[] {
  const fused = new Map<string, { chunk: ContextChunk; score: number }>();
  for (const list of lists) {
    list.forEach((chunk, rank) => {
      const key = keyOf(chunk);
      const entry = fused.get(key) ?? { chunk, score: 0 };
      entry.score += 1 / (RRF_K + rank + 1);
      fused.set(key, entry);
    });
  }
  return [...fused.values()].sort((a, b) => b.score - a.score).map(({ chunk, score }) => ({ ...chunk, score }));
}

const byScore = (a: ContextChunk, b: ContextChunk) => (b.score ?? 0) - (a.score ?? 0);

/**
 * Full-text search (always) and vector search (when configured), merged by reciprocal rank fusion when
 * both return hits. Then enforces the per-paper cap and tops every paper up with its lead chunks, so
 * each picked source is represented even when the query matches little of it.
 */
export async function retrieveChunks(input: RetrieveInput): Promise<RetrieveResult> {
  const topK = input.topK ?? 24;
  const perPaperCap = input.perPaperCap ?? 6;
  const minPerPaper = input.minPerPaper ?? 1;
  const need = Math.min(perPaperCap, Math.max(minPerPaper, input.fillPerPaper ?? minPerPaper));
  const minScore = input.minScore ?? 0.2;
  const paperIds = [...new Set(input.paperIds)];
  if (!paperIds.length) return { chunks: [], papersWithoutChunks: [], lowRelevance: true };

  const limit = Math.max(topK * 3, perPaperCap * paperIds.length);
  const lexical = buildLexicalQuery(input.query);
  const lexicalHits =
    lexical.primary || lexical.secondary ? [...(await input.backend.lexicalSearch({ query: lexical, paperIds, limit }))].sort(byScore) : [];
  const vectorHits = input.backend.vector ? [...(await vectorSearch(input.backend.vector, input.query, paperIds, limit))].sort(byScore) : [];

  const relevant = new Set<string>([
    ...lexicalHits.map(keyOf),
    ...vectorHits.filter((hit) => (hit.score ?? 0) >= minScore).map(keyOf),
  ]);
  const ranked = lexicalHits.length && vectorHits.length ? fuseRankings([lexicalHits, vectorHits]) : lexicalHits.length ? lexicalHits : vectorHits;

  const allowed = new Set(paperIds);
  const seen = new Set<string>();
  const perPaper = new Map<string, ContextChunk[]>();
  const add = (chunk: ContextChunk) => {
    const key = keyOf(chunk);
    if (!allowed.has(chunk.paperId) || seen.has(key)) return;
    seen.add(key);
    const list = perPaper.get(chunk.paperId) ?? [];
    list.push(chunk);
    perPaper.set(chunk.paperId, list);
  };
  ranked.forEach(add);

  const short = paperIds.filter((id) => (perPaper.get(id)?.length ?? 0) < need);
  if (short.length && need > 0) {
    const lead = await input.backend.leadChunks({ paperIds: short, perPaper: need });
    const wanted = new Set(short);
    for (const chunk of lead) if (wanted.has(chunk.paperId)) add({ ...chunk, score: 0 });
  }

  const guaranteed: ContextChunk[] = [];
  const optional: ContextChunk[] = [];
  for (const list of perPaper.values()) {
    list.slice(0, perPaperCap).forEach((chunk, i) => {
      if (i < need) guaranteed.push(chunk);
      else if (relevant.has(keyOf(chunk))) optional.push(chunk);
    });
  }
  optional.sort(byScore);
  const chunks = [...guaranteed, ...optional.slice(0, Math.max(0, topK - guaranteed.length))];

  return {
    chunks,
    papersWithoutChunks: paperIds.filter((id) => !perPaper.get(id)?.length),
    lowRelevance: !chunks.some((c) => relevant.has(keyOf(c))),
  };
}

/** A failed embedding call must not stop drafting: full-text results are still used. */
async function vectorSearch(
  vector: NonNullable<RetrievalBackend["vector"]>,
  query: RetrievalQuery,
  paperIds: string[],
  limit: number,
): Promise<ContextChunk[]> {
  try {
    const embedding = await vector.embedQuery(queryText(query));
    return await vector.search({ embedding, paperIds, limit });
  } catch (error) {
    console.warn(JSON.stringify({ event: "retrieval.vector_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return [];
  }
}
