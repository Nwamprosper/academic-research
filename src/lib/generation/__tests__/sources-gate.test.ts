import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESENTATION_COPY } from "@/lib/copy/presentation";

const mocks = vi.hoisted(() => ({
  canPerform: vi.fn(),
  reserveAction: vi.fn(),
  getPlanConfig: vi.fn(),
  loadSelectedPapers: vi.fn(),
  readyProjectFiles: vi.fn(),
  user: { findUniqueOrThrow: vi.fn() },
  generation: { create: vi.fn() },
}));

vi.mock("@/lib/db", () => ({ db: { user: mocks.user, generation: mocks.generation } }));
vi.mock("@/lib/billing/gate", () => ({ canPerform: mocks.canPerform, reserveAction: mocks.reserveAction, chargeAction: vi.fn() }));
vi.mock("@/lib/billing/config", () => ({ getPlanConfig: mocks.getPlanConfig }));
vi.mock("@/lib/generation/store", () => ({
  loadSelectedPapers: mocks.loadSelectedPapers,
  documentSources: vi.fn(),
  ensureIngested: vi.fn(),
  retrievalBackend: vi.fn(),
  fileChunks: vi.fn(),
}));
vi.mock("@/lib/uploads/index-file", () => ({ ensureFilesIndexed: vi.fn() }));
vi.mock("@/lib/uploads/service", () => ({ readyProjectFiles: mocks.readyProjectFiles }));
vi.mock("@/lib/it-report/background-papers", () => ({ autoPickBackgroundPapers: vi.fn(async () => []) }));
vi.mock("@/lib/ai/generate", () => ({ generate: vi.fn() }));

import { createGeneration } from "../pipeline";

const paper = (id: string) => ({ id, title: id });
const file = (id: string) => ({ id, originalName: `${id}.docx`, kind: "docx" });

function loaded(papers: number) {
  return {
    project: { id: "p1", topic: "Malaria", title: "Malaria", projectType: "general", briefJson: null, briefConfirmedAt: null },
    papers: Array.from({ length: papers }, (_, i) => paper(`paper-${i}`)),
    retracted: [],
  };
}

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  mocks.user.findUniqueOrThrow.mockResolvedValue({ plan: "student" });
  mocks.getPlanConfig.mockResolvedValue({ id: "student", freeDocumentShort: false });
  mocks.reserveAction.mockImplementation(async (_u, _a, create) => create({ generation: mocks.generation }, 25));
  mocks.generation.create.mockResolvedValue({ id: "g1" });
  mocks.readyProjectFiles.mockResolvedValue([]);
});

describe("source minimums with uploads", () => {
  it("counts ready uploaded files towards a literature review's three sources", async () => {
    mocks.loadSelectedPapers.mockResolvedValue(loaded(1));
    mocks.readyProjectFiles.mockResolvedValue([file("f1"), file("f2")]);
    await expect(createGeneration({ userId: "u1", projectId: "p1", kind: "lit-review" })).resolves.toBe("g1");
  });

  it("still refuses when papers and files together are too few", async () => {
    mocks.loadSelectedPapers.mockResolvedValue(loaded(1));
    mocks.readyProjectFiles.mockResolvedValue([file("f1")]);
    await expect(createGeneration({ userId: "u1", projectId: "p1", kind: "lit-review" })).rejects.toThrow("You have 2");
    expect(mocks.reserveAction).not.toHaveBeenCalled();
  });

  it("answers a question from uploaded files alone", async () => {
    mocks.loadSelectedPapers.mockResolvedValue(loaded(0));
    mocks.readyProjectFiles.mockResolvedValue([file("f1")]);
    await expect(createGeneration({ userId: "u1", projectId: "p1", kind: "qa", question: "What was found?" })).resolves.toBe("g1");
  });
});

describe("presentation requests", () => {
  it("need at least one ready uploaded file", async () => {
    mocks.loadSelectedPapers.mockResolvedValue(loaded(3));
    await expect(createGeneration({ userId: "u1", projectId: "p1", kind: "presentation" })).rejects.toThrow(PRESENTATION_COPY.needFile);
  });

  it("use only the files (no papers) and keep the instructions", async () => {
    mocks.loadSelectedPapers.mockResolvedValue(loaded(2));
    mocks.readyProjectFiles.mockResolvedValue([file("f1")]);
    await createGeneration({ userId: "u1", projectId: "p1", kind: "presentation", instructions: "About 10 slides." });
    expect(mocks.reserveAction).toHaveBeenCalledWith("u1", "presentation", expect.any(Function));
    expect(mocks.generation.create.mock.calls[0][0].data).toMatchObject({
      task: "presentation",
      inputPaperIds: [],
      instructions: "About 10 slides.",
      coinAction: "presentation",
    });
  });

  it("keep the wizard's slide count and tone in the format, and accept all questions skipped", async () => {
    mocks.loadSelectedPapers.mockResolvedValue(loaded(0));
    mocks.readyProjectFiles.mockResolvedValue([file("f1")]);
    await createGeneration({ userId: "u1", projectId: "p1", kind: "presentation", deckOptions: { slideCount: 12, tone: "formal" } });
    expect(mocks.generation.create.mock.calls.at(-1)![0].data.format).toBe("deck1;slides=12;tone=formal");
    await createGeneration({ userId: "u1", projectId: "p1", kind: "presentation", deckOptions: { slideCount: null, tone: "plain" } });
    expect(mocks.generation.create.mock.calls.at(-1)![0].data.format).toBe("deck1;tone=plain");
    await createGeneration({ userId: "u1", projectId: "p1", kind: "presentation" });
    expect(mocks.generation.create.mock.calls.at(-1)![0].data.format).toBe("deck1;tone=plain");
  });
});
