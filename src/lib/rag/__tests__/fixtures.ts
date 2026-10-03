import type { ContextChunk, PaperMeta } from "../types";

export function paper(overrides: Partial<PaperMeta> & { id: string }): PaperMeta {
  return {
    title: `Study ${overrides.id}`,
    authors: [{ name: "Jane Smith" }],
    year: 2021,
    venue: "Journal of Tests",
    doi: null,
    landingUrl: null,
    isOpenAccess: false,
    oaPdfUrl: null,
    abstract: null,
    ...overrides,
  };
}

/** Deterministic prose: `count` sentences of roughly 15 words each. */
export function sentences(count: number, seed = "The intervention"): string {
  return Array.from(
    { length: count },
    (_, i) => `${seed} number ${i + 1} was associated with measurable changes in student outcomes across the sampled schools.`,
  ).join(" ");
}

export function chunk(overrides: Partial<ContextChunk> & { paperId: string; index: number }): ContextChunk {
  return {
    chunkId: `${overrides.paperId}-chunk-${overrides.index}`,
    page: overrides.index + 1,
    pageEnd: overrides.index + 1,
    section: "Results",
    text: `Finding ${overrides.index} from ${overrides.paperId}.`,
    tokenCount: 10,
    source: "pdf",
    score: 0.5,
    ...overrides,
  };
}
