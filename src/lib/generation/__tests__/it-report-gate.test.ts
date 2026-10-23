import { beforeEach, describe, expect, it, vi } from "vitest";
import { AIConfigError } from "@/lib/ai/errors";
import { actionForOutput } from "@/lib/billing/actions";
import { GateError } from "@/lib/billing/errors";
import { emptyBrief } from "@/lib/brief/schema";
import { IT_REPORT_COPY } from "@/lib/copy/it-report";

const mocks = vi.hoisted(() => ({
  canPerform: vi.fn(),
  reserveAction: vi.fn(),
  chargeAction: vi.fn(),
  getPlanConfig: vi.fn(),
  loadSelectedPapers: vi.fn(),
  user: { findUniqueOrThrow: vi.fn() },
  generation: { create: vi.fn() },
}));

vi.mock("@/lib/db", () => ({ db: { user: mocks.user, generation: mocks.generation } }));
vi.mock("@/lib/billing/gate", () => ({ canPerform: mocks.canPerform, reserveAction: mocks.reserveAction, chargeAction: mocks.chargeAction }));
vi.mock("@/lib/billing/config", () => ({ getPlanConfig: mocks.getPlanConfig }));
vi.mock("@/lib/generation/store", () => ({
  loadSelectedPapers: mocks.loadSelectedPapers,
  documentSources: vi.fn(),
  ensureIngested: vi.fn(),
  retrievalBackend: vi.fn(),
  fileChunks: vi.fn(),
}));
vi.mock("@/lib/uploads/index-file", () => ({ ensureFilesIndexed: vi.fn() }));
vi.mock("@/lib/uploads/service", () => ({ readyProjectFiles: vi.fn(async () => []) }));
vi.mock("@/lib/it-report/background-papers", () => ({ autoPickBackgroundPapers: vi.fn(async () => []) }));
vi.mock("@/lib/ai/generate", () => ({ generate: vi.fn() }));

import { createGeneration } from "../pipeline";

const USER = "user-1";
const wallet = { plan: "free" };

function project(confirmed: boolean) {
  return {
    project: {
      id: "p1",
      topic: "Industrial training",
      title: "IT report",
      briefJson: { ...emptyBrief(), project_type: "it-report", training_organization: "Dangote Cement" },
      briefConfirmedAt: confirmed ? new Date() : null,
    },
    papers: [],
    retracted: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("OPENAI_API_KEY", "");
  mocks.user.findUniqueOrThrow.mockResolvedValue({ plan: "student" });
  mocks.getPlanConfig.mockImplementation(async (plan: string) => ({ id: plan, freeDocumentShort: plan === "free" }));
  mocks.loadSelectedPapers.mockResolvedValue(project(true));
  mocks.reserveAction.mockImplementation(async (_u, _a, create) => create({ generation: mocks.generation }, 35));
  mocks.generation.create.mockResolvedValue({ id: "g1" });
  mocks.canPerform.mockResolvedValue({ ok: true, cost: 35, wallet });
});

describe("IT report gating", () => {
  it("maps the output to the it-report coin action", () => {
    expect(actionForOutput("it-report", undefined, { freeDocumentShort: true })).toBe("it-report");
    expect(actionForOutput("it-report", undefined, { freeDocumentShort: true, documentPreview: true })).toBe("it-report-preview");
  });

  it("writes Chapter One only on Free, reserving the preview action", async () => {
    mocks.user.findUniqueOrThrow.mockResolvedValue({ plan: "free" });
    mocks.getPlanConfig.mockImplementation(async (plan: string) => ({ id: plan, freeDocumentShort: plan === "free", documentPreview: plan === "free" }));
    mocks.reserveAction.mockImplementation(async (_u, _a, create) => create({ generation: mocks.generation }, 11));
    await expect(createGeneration({ userId: USER, projectId: "p1", kind: "it-report" })).resolves.toBe("g1");
    expect(mocks.reserveAction).toHaveBeenCalledWith(USER, "it-report-preview", expect.any(Function));
    expect(mocks.generation.create.mock.calls[0][0].data).toMatchObject({ coinAction: "it-report-preview", coinCost: 11 });
  });

  it("starts with zero selected papers once the brief is confirmed, reserving 35 coins", async () => {
    await expect(createGeneration({ userId: USER, projectId: "p1", kind: "it-report", instructions: "Focus on safety." })).resolves.toBe("g1");
    expect(mocks.reserveAction).toHaveBeenCalledWith(USER, "it-report", expect.any(Function));
    expect(mocks.generation.create.mock.calls[0][0].data).toMatchObject({
      task: "it-report",
      inputPaperIds: [],
      coinAction: "it-report",
      coinCost: 35,
      instructions: "Focus on safety.",
    });
  });

  it("asks for confirmed project details first", async () => {
    mocks.loadSelectedPapers.mockResolvedValue(project(false));
    await expect(createGeneration({ userId: USER, projectId: "p1", kind: "it-report" })).rejects.toThrow(IT_REPORT_COPY.needBrief);
    expect(mocks.reserveAction).not.toHaveBeenCalled();
  });

  it("reports the plan lock before the missing brief on Free", async () => {
    mocks.user.findUniqueOrThrow.mockResolvedValue({ plan: "free" });
    mocks.loadSelectedPapers.mockResolvedValue(project(false));
    mocks.canPerform.mockResolvedValue({ ok: false, reason: "NEED_UPGRADE", message: "This feature is available on Student and Pro.", cost: 35, wallet });
    const error = await createGeneration({ userId: USER, projectId: "p1", kind: "it-report" }).catch((e) => e);
    expect(error).toBeInstanceOf(GateError);
    expect(error.reason).toBe("NEED_UPGRADE");
  });

  it("is locked on Free even with a confirmed brief (the gate refuses the reservation)", async () => {
    mocks.user.findUniqueOrThrow.mockResolvedValue({ plan: "free" });
    mocks.reserveAction.mockRejectedValue(new GateError("NEED_UPGRADE", "This feature is available on Student and Pro."));
    await expect(createGeneration({ userId: USER, projectId: "p1", kind: "it-report" })).rejects.toMatchObject({ reason: "NEED_UPGRADE" });
    expect(mocks.generation.create).not.toHaveBeenCalled();
  });

  it("degrades to the neutral unavailable error without keys", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await expect(createGeneration({ userId: USER, projectId: "p1", kind: "it-report" })).rejects.toBeInstanceOf(AIConfigError);
    expect(mocks.reserveAction).not.toHaveBeenCalled();
  });
});
