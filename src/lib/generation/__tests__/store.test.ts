import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const tx = {
    document: { upsert: vi.fn(), update: vi.fn() },
    chunk: { deleteMany: vi.fn(), createManyAndReturn: vi.fn() },
    $executeRaw: vi.fn(),
    $executeRawUnsafe: vi.fn(),
  };
  return {
    tx,
    db: {
      document: { findMany: vi.fn() },
      chunk: { findMany: vi.fn() },
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
    embedTexts: vi.fn(),
    ingestPaper: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/ai/embeddings", () => ({
  embedTexts: mocks.embedTexts,
  embedQuery: vi.fn(),
  toVectorLiteral: (v: number[]) => `[${v.join(",")}]`,
}));
vi.mock("@/lib/rag/ingest", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rag/ingest")>()),
  ingestPaper: mocks.ingestPaper,
}));

import type { Paper } from "@/generated/prisma/client";
import { ensureEmbedded, ensureIngested, needsIngest, retrievalBackend, type UsageRecord } from "../store";

const paper = { id: "p1", isOpenAccess: false, oaPdfUrl: null, title: "A study", authors: [], year: 2020 } as unknown as Paper;
const chunks = [
  { index: 0, page: null, pageEnd: null, section: "Abstract", text: "Phonics improved reading.", tokenCount: 5 },
  { index: 1, page: null, pageEnd: null, section: null, text: "Sample of 120 pupils.", tokenCount: 5 },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.db.document.findMany.mockResolvedValue([]);
  mocks.ingestPaper.mockResolvedValue({
    paperId: "p1",
    source: "abstract",
    status: "abstract_only",
    pageCount: null,
    chunks,
    fallbackReason: "not_open_access",
    referencesRemoved: false,
    extractedAt: new Date(),
  });
  mocks.tx.document.upsert.mockResolvedValue({ id: "d1" });
  mocks.tx.chunk.createManyAndReturn.mockResolvedValue([
    { id: "c0", index: 0 },
    { id: "c1", index: 1 },
  ]);
});

describe("ensureIngested", () => {
  it("stores chunks without embeddings in one transaction when no embedding key is set", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const usage: UsageRecord[] = [];
    await ensureIngested([paper], { usage });
    expect(mocks.embedTexts).not.toHaveBeenCalled();
    expect(mocks.db.$transaction).toHaveBeenCalledTimes(1);
    expect(mocks.tx.document.upsert.mock.calls[0][0].create).toMatchObject({ paperId: "p1", embeddingModel: null, status: "abstract_only" });
    expect(mocks.tx.chunk.createManyAndReturn.mock.calls[0][0].data).toHaveLength(2);
    expect(mocks.tx.$executeRaw).not.toHaveBeenCalled();
    expect(usage).toEqual([]);
  });

  it("embeds before writing and stores vectors when the key is set", async () => {
    vi.stubEnv("OPENAI_API_KEY", "set");
    mocks.embedTexts.mockResolvedValue({ model: "text-embedding-3-small", dimensions: 2, vectors: [[1, 0], [0, 1]], totalTokens: 10 });
    const usage: UsageRecord[] = [];
    await ensureIngested([paper], { usage });
    expect(mocks.embedTexts).toHaveBeenCalledWith(chunks.map((c) => c.text));
    expect(mocks.tx.document.upsert.mock.calls[0][0].create.embeddingModel).toBe("text-embedding-3-small");
    expect(mocks.tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(usage).toMatchObject([{ task: "embed", provider: "openai", inputTokens: 10 }]);
  });

  it("does not re-ingest a stored paper only because it has no embeddings", () => {
    const doc = { status: "abstract_only", source: "abstract", fallbackReason: "not_open_access", updatedAt: new Date() };
    expect(needsIngest(paper, doc)).toBe(false);
    expect(needsIngest(paper, null)).toBe(true);
    expect(needsIngest(paper, { ...doc, status: "failed" })).toBe(true);
  });
});

describe("ensureEmbedded", () => {
  it("is a no-op without an embedding key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    await ensureEmbedded({ paperIds: ["p1"] }, []);
    expect(mocks.db.document.findMany).not.toHaveBeenCalled();
  });

  it("lazily embeds chunks stored without embeddings once a key is added", async () => {
    vi.stubEnv("OPENAI_API_KEY", "set");
    mocks.db.document.findMany.mockResolvedValue([{ id: "d1" }]);
    mocks.db.chunk.findMany.mockResolvedValue([
      { id: "c0", text: "a" },
      { id: "c1", text: "b" },
    ]);
    mocks.embedTexts.mockResolvedValue({ model: "text-embedding-3-small", dimensions: 2, vectors: [[1, 0], [0, 1]], totalTokens: 4 });
    const usage: UsageRecord[] = [];
    await ensureEmbedded({ paperIds: ["p1"], fileIds: ["f1"] }, usage);
    const where = mocks.db.document.findMany.mock.calls[0][0].where;
    expect(where.AND[1]).toEqual({ OR: [{ embeddingModel: null }, { embeddingModel: { not: "text-embedding-3-small" } }] });
    expect(mocks.tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(mocks.tx.document.update).toHaveBeenCalledWith({ where: { id: "d1" }, data: { embeddingModel: "text-embedding-3-small" } });
    expect(usage).toHaveLength(1);
  });
});

describe("retrievalBackend", () => {
  it("uses full-text search alone without a key and adds vectors with one", () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    expect(retrievalBackend([]).vector).toBeUndefined();
    vi.stubEnv("OPENAI_API_KEY", "set");
    expect(retrievalBackend([]).vector).toBeDefined();
  });
});
