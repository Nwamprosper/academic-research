import { beforeEach, describe, expect, it, vi } from "vitest";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";

const mocks = vi.hoisted(() => ({
  reserveAction: vi.fn(),
  chargeAction: vi.fn(),
  generate: vi.fn(),
  generation: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  paper: { findMany: vi.fn() },
  projectFile: { findMany: vi.fn() },
  chunk: { findMany: vi.fn() },
  generationCitation: { createMany: vi.fn() },
  usageEvent: { createMany: vi.fn() },
  keepsVersions: vi.fn(),
  snapshotOutput: vi.fn(),
}));

vi.mock("@/lib/versions/history", () => ({ keepsVersions: mocks.keepsVersions, snapshotOutput: mocks.snapshotOutput }));

vi.mock("@/lib/db", () => {
  const db = {
    generation: mocks.generation,
    paper: mocks.paper,
    projectFile: mocks.projectFile,
    chunk: mocks.chunk,
    generationCitation: mocks.generationCitation,
    usageEvent: mocks.usageEvent,
    $transaction: vi.fn(async (arg: unknown) => (typeof arg === "function" ? arg(db) : Promise.all(arg as Promise<unknown>[]))),
  };
  return { db };
});
vi.mock("@/lib/billing/gate", () => ({ reserveAction: mocks.reserveAction, chargeAction: mocks.chargeAction }));
vi.mock("@/lib/ai/generate", () => ({ generate: mocks.generate }));
vi.mock("@/lib/generation/store", () => ({
  retrievalBackend: () => ({ lexicalSearch: vi.fn(async () => []), leadChunks: vi.fn(async () => []) }),
}));

import { chapterVersions, refreshCitedFlags, rewriteChapter } from "../rewrite";

const USER = "user-1";
const CH1 = "## Chapter 1: Introduction and objectives of the training\n\nI trained at [Name of organisation].";
const CH2_RAW = "## Chapter 2: Description of the organisation\n\nThe corporation is in Ikeja [F1:c0].";
const CH2_DISPLAY = "## Chapter 2: Description of the organisation\n\nThe corporation is in Ikeja [[cite:file:f1@-]].";
const REFS = "## References\n\nThe references are listed in the Sources section.";
const updatedAt = new Date("2026-10-03T10:00:00Z");

const parent = {
  id: "out1",
  userId: USER,
  projectId: "p1",
  task: "it-report",
  status: "complete",
  rawContent: [CH1, CH2_RAW, REFS].join("\n\n"),
  content: [CH1, CH2_DISPLAY, REFS].join("\n\n"),
  inputPaperIds: [],
  references: {
    entries: [{ paperId: "file:f1", inText: "Logbook.jpg", text: "Unpublished document: Logbook.jpg", title: "Logbook.jpg", doi: null, url: null, basis: "upload", cited: true }],
    sourceOrder: { paperIds: [], fileIds: ["f1"] },
  },
  updatedAt,
  project: { topic: "IT report", briefJson: null, briefConfirmedAt: null },
};

const result = (text: string) => ({
  text,
  usage: { inputTokens: 1000, outputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0 },
  provider: "anthropic",
  model: "claude-sonnet-5-5",
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("OPENAI_API_KEY", "");
  mocks.generation.findFirst.mockResolvedValue(parent);
  mocks.generation.findUniqueOrThrow.mockResolvedValue(parent);
  mocks.generation.create.mockResolvedValue({ id: "rw1", coinCost: 5 });
  mocks.generation.update.mockResolvedValue({});
  mocks.generation.updateMany.mockResolvedValue({ count: 1 });
  mocks.reserveAction.mockImplementation(async (_u, _a, create) => create({ generation: mocks.generation }, 5));
  mocks.chargeAction.mockResolvedValue({ plan: "student" });
  mocks.paper.findMany.mockResolvedValue([]);
  mocks.projectFile.findMany.mockResolvedValue([{ id: "f1", originalName: "Logbook.jpg", kind: "image" }]);
  mocks.chunk.findMany.mockResolvedValue([
    {
      id: "c-f1-0",
      index: 0,
      page: null,
      pageEnd: null,
      section: null,
      text: "Week 1: introduced to the corporation in Ikeja.",
      tokenCount: 12,
      document: { paperId: null, projectFileId: "f1", source: "upload" },
    },
  ]);
  mocks.generationCitation.createMany.mockResolvedValue({ count: 0 });
  mocks.usageEvent.createMany.mockResolvedValue({ count: 1 });
  mocks.keepsVersions.mockResolvedValue(false);
  mocks.snapshotOutput.mockResolvedValue(undefined);
});

describe("rewriteChapter version history", () => {
  it("keeps the whole output as a version before a Pro rewrite", async () => {
    mocks.keepsVersions.mockResolvedValue(true);
    mocks.generate.mockResolvedValue(result("The water corporation operates from Ikeja [F1:c0]."));
    const out = await rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2", instructions: "" });
    expect(out.ok).toBe(true);
    expect(mocks.snapshotOutput).toHaveBeenCalledTimes(1);
    expect(mocks.snapshotOutput.mock.calls[0][1]).toMatchObject({
      userId: USER,
      generationId: "out1",
      content: parent.content,
      rawContent: parent.rawContent,
      reason: "rewrite",
      section: "chapter-2",
    });
  });

  it("keeps no version on other plans", async () => {
    mocks.generate.mockResolvedValue(result("The water corporation operates from Ikeja [F1:c0]."));
    await rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2", instructions: "" });
    expect(mocks.snapshotOutput).not.toHaveBeenCalled();
  });
});

describe("rewriteChapter", () => {
  it("replaces the chapter in place, keeps the old version on the rewrite row and charges 5 coins", async () => {
    mocks.generate.mockResolvedValue(result("The water corporation operates from Ikeja [F1:c0]. [Organisational structure]"));
    const out = await rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2", instructions: "Be more formal." });
    expect(out).toEqual({ ok: true, wallet: { plan: "student" } });

    expect(mocks.reserveAction).toHaveBeenCalledWith(USER, "rewrite", expect.any(Function));
    expect(mocks.generation.create.mock.calls[0][0].data).toMatchObject({
      task: "edit",
      parentGenerationId: "out1",
      section: "chapter-2",
      instructions: "Be more formal.",
      coinAction: "rewrite",
      coinCost: 5,
    });

    const parentUpdate = mocks.generation.updateMany.mock.calls[0][0];
    expect(parentUpdate.where).toEqual({ id: "out1", updatedAt });
    expect(parentUpdate.data.rawContent).toBe(
      [CH1, "## Chapter 2: Description of the organisation\n\nThe water corporation operates from Ikeja [F1:c0]. [Organisational structure]", REFS].join("\n\n"),
    );
    expect(parentUpdate.data.content).toContain("operates from Ikeja [[cite:file:f1@-]].");
    expect(parentUpdate.data.content.startsWith(CH1)).toBe(true);
    expect(parentUpdate.data.references.entries[0].cited).toBe(true);

    const rowUpdate = mocks.generation.update.mock.calls.find((c) => c[0].where.id === "rw1")![0];
    expect(rowUpdate.data.status).toBe("complete");
    expect(rowUpdate.data.references.previous).toEqual({ content: CH2_DISPLAY, rawContent: CH2_RAW });
    expect(mocks.chargeAction).toHaveBeenCalledWith(USER, "rewrite", expect.objectContaining({ generationId: "rw1", coins: 5 }));

    const prompt = mocks.generate.mock.calls[0][0];
    expect(prompt.task).toBe("edit");
    expect(prompt.context).toContain("[F1:c0]");
    expect(prompt.messages.at(-1).content).toContain("<report>");
  });

  it("keeps the original and charges nothing when the rewrite cites a source that does not exist", async () => {
    mocks.generate.mockResolvedValue(result("The corporation is large [F3:c9]."));
    const out = await rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2" });
    expect(out).toEqual({ ok: false, message: IT_REPORT_COPY.errors.unverified });
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.generation.updateMany).not.toHaveBeenCalled();
    expect(mocks.chargeAction).not.toHaveBeenCalled();
    expect(mocks.generation.update.mock.calls.at(-1)![0].data.status).toBe("failed");
  });

  it("re-reads the report when another rewrite saved first, so neither change is lost", async () => {
    const newer = { ...parent, updatedAt: new Date("2026-10-03T10:05:00Z"), content: parent.content.replace("I trained", "I was trained") };
    mocks.generation.findUniqueOrThrow.mockResolvedValueOnce(parent).mockResolvedValueOnce(newer);
    mocks.generation.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    mocks.generate.mockResolvedValue(result("Rewritten [F1:c0]."));
    await expect(rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2" })).resolves.toMatchObject({ ok: true });
    const second = mocks.generation.updateMany.mock.calls[1][0];
    expect(second.where.updatedAt).toEqual(newer.updatedAt);
    expect(second.data.content).toContain("I was trained");
    expect(second.data.content).toContain("Rewritten [[cite:file:f1@-]].");
  });

  it("refuses the References section, unknown chapters and unfinished reports without reserving coins", async () => {
    await expect(rewriteChapter({ userId: USER, outputId: "out1", chapterId: "references" })).resolves.toEqual({
      ok: false,
      message: IT_REPORT_COPY.errors.notFound,
    });
    mocks.generation.findFirst.mockResolvedValueOnce({ ...parent, status: "streaming" });
    await expect(rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2" })).resolves.toEqual({
      ok: false,
      message: IT_REPORT_COPY.errors.notRewritable,
    });
    mocks.generation.findFirst.mockResolvedValueOnce({ ...parent, task: "lit-review" });
    await expect(rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2" })).resolves.toMatchObject({ ok: false });
    expect(mocks.reserveAction).not.toHaveBeenCalled();
  });

  it("returns the gate's reason when coins or plan do not allow a rewrite", async () => {
    const { GateError } = await import("@/lib/billing/errors");
    mocks.reserveAction.mockRejectedValue(new GateError("OUT_OF_COINS", "You have used your free coins."));
    await expect(rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2" })).resolves.toMatchObject({
      ok: false,
      reason: "OUT_OF_COINS",
    });
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("uses the neutral unavailable message without keys", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await expect(rewriteChapter({ userId: USER, outputId: "out1", chapterId: "chapter-2" })).resolves.toEqual({
      ok: false,
      message: "This feature is temporarily unavailable. Please try again later.",
    });
    expect(mocks.reserveAction).not.toHaveBeenCalled();
  });
});

describe("chapter versions", () => {
  it("lists replaced versions per chapter, newest first", async () => {
    const at = new Date("2026-10-03T11:00:00Z");
    mocks.generation.findMany.mockResolvedValue([
      { id: "rw2", section: "chapter-2", createdAt: at, instructions: null, references: { previous: { content: "v2", rawContent: "v2" } } },
      { id: "rw1", section: "chapter-2", createdAt: at, instructions: "Shorter", references: { previous: { content: "v1", rawContent: "v1" } } },
      { id: "rw0", section: null, createdAt: at, instructions: null, references: null },
    ]);
    await expect(chapterVersions(USER, "out1")).resolves.toEqual([
      { id: "rw2", section: "chapter-2", createdAt: at, instructions: null, previous: "v2" },
      { id: "rw1", section: "chapter-2", createdAt: at, instructions: "Shorter", previous: "v1" },
    ]);
    expect(mocks.generation.findMany.mock.calls[0][0].where).toMatchObject({ userId: USER, parentGenerationId: "out1", task: "edit", status: "complete" });
  });

  it("recomputes which sources are cited from the assembled content", () => {
    const entries = parent.references.entries as never[];
    expect(refreshCitedFlags(entries, "No citations left.")[0]).toMatchObject({ cited: false });
    expect(refreshCitedFlags(entries, "Cited [[cite:file:f1@2]].")[0]).toMatchObject({ cited: true });
  });
});
