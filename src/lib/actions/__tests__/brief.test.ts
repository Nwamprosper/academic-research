import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyBrief } from "@/lib/brief/schema";
import { GateError } from "@/lib/billing/errors";
import { BRIEF_COPY } from "@/lib/copy/brief";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  reserveAction: vi.fn(),
  chargeAction: vi.fn(),
  extractBrief: vi.fn(),
  project: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  usageEvent: { create: vi.fn() },
  generation: { create: vi.fn(), updateMany: vi.fn() },
}));

vi.mock("@/lib/session", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/billing/gate", () => ({ reserveAction: mocks.reserveAction, chargeAction: mocks.chargeAction }));
vi.mock("@/lib/ai/prompts", () => ({ PROMPT_VERSION: "test" }));
vi.mock("@/lib/brief/extract", () => ({ BRIEF_TASK: "extract-fields", extractBrief: mocks.extractBrief }));
vi.mock("@/lib/db", () => ({ db: { project: mocks.project, usageEvent: mocks.usageEvent, generation: mocks.generation } }));

import { analyseBriefAction, saveBriefAction, saveOwnWorkAction } from "../brief";

const OWNER = "user-1";
const TEXT = "I completed my industrial training at MTN in Lagos. School: University of Lagos.";
const wallet = { plan: "free" };
const usage = { inputTokens: 400, outputTokens: 150, cacheReadTokens: 0, cacheWriteTokens: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({ id: OWNER, plan: "free" });
  mocks.project.findFirst.mockImplementation(async ({ where }) =>
    where.id === "p1" && where.userId === OWNER
      ? { id: "p1", briefJson: { ...emptyBrief(), institution: "University of Ibadan" }, briefConfirmedAt: new Date() }
      : null,
  );
  mocks.reserveAction.mockImplementation(async (_userId, _action, create) => create({ generation: mocks.generation }, 2));
  mocks.generation.create.mockResolvedValue({ id: "g1", coinCost: 2 });
  mocks.generation.updateMany.mockResolvedValue({ count: 1 });
  mocks.usageEvent.create.mockResolvedValue({ id: "ue1" });
  mocks.chargeAction.mockResolvedValue(wallet);
});

describe("analyseBriefAction", () => {
  it("charges the brief only after a successful reading, and reports conflicts with saved details", async () => {
    mocks.extractBrief.mockResolvedValue({
      ok: true,
      brief: { ...emptyBrief(), institution: "University of Lagos", location: "Lagos" },
      warnings: [],
      usage,
      provider: "anthropic",
      model: "claude-sonnet-5-5",
    });
    const result = await analyseBriefAction("p1", TEXT);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.proposed.institution).toBe("University of Lagos");
    expect(result.proposed.location).toBe("Lagos");
    expect(result.conflicts).toEqual([{ field: "institution", current: "University of Ibadan", proposed: "University of Lagos" }]);
    expect(mocks.reserveAction).toHaveBeenCalledWith(OWNER, "brief", expect.any(Function));
    expect(mocks.generation.create.mock.calls[0][0].data).toMatchObject({ status: "validating", coinAction: "brief", coinCost: 2, projectId: "p1" });
    expect(mocks.chargeAction).toHaveBeenCalledWith(OWNER, "brief", expect.objectContaining({ usageEventId: "ue1", generationId: "g1", coins: 2 }));
    expect(mocks.generation.updateMany).toHaveBeenCalledWith({ where: { id: "g1", status: "validating" }, data: { status: "complete" } });
    expect(mocks.project.updateMany).not.toHaveBeenCalled();
  });

  it("falls back to the form without charging when reading is unavailable", async () => {
    mocks.extractBrief.mockResolvedValue({ ok: false, reason: "unavailable", usage });
    await expect(analyseBriefAction("p1", TEXT)).resolves.toEqual({ ok: false, fallback: true, message: BRIEF_COPY.unavailable });
    expect(mocks.chargeAction).not.toHaveBeenCalled();
    expect(mocks.generation.updateMany).toHaveBeenCalledWith({ where: { id: "g1", status: "validating" }, data: { status: "failed" } });
  });

  it("does not charge when the output cannot be read", async () => {
    mocks.extractBrief.mockResolvedValue({ ok: false, reason: "unreadable", usage });
    await expect(analyseBriefAction("p1", TEXT)).resolves.toMatchObject({ ok: false, fallback: true, message: BRIEF_COPY.unreadable });
    expect(mocks.chargeAction).not.toHaveBeenCalled();
  });

  it("returns the gate's reason when coins or the account do not allow it", async () => {
    mocks.reserveAction.mockRejectedValue(new GateError("OUT_OF_COINS", "No coins", wallet as never));
    await expect(analyseBriefAction("p1", TEXT)).resolves.toEqual({ ok: false, reason: "OUT_OF_COINS", message: "No coins", wallet });
    expect(mocks.extractBrief).not.toHaveBeenCalled();
  });

  it("refuses other users' projects and very short descriptions", async () => {
    await expect(analyseBriefAction("p2", TEXT)).resolves.toMatchObject({ ok: false });
    await expect(analyseBriefAction("p1", "hi")).resolves.toEqual({ ok: false, message: BRIEF_COPY.tooShort });
    expect(mocks.reserveAction).not.toHaveBeenCalled();
  });
});

describe("saveBriefAction", () => {
  it("saves confirmed details for free, scoped by user, with the work type in step", async () => {
    const result = await saveBriefAction("p1", { ...emptyBrief(), project_type: "phd-thesis", institution: "UNILAG" });
    expect(result).toMatchObject({ ok: true, brief: { institution: "UNILAG", project_type: "phd-thesis" } });
    const args = mocks.project.updateMany.mock.calls[0][0];
    expect(args.where).toEqual({ id: "p1", userId: OWNER });
    expect(args.data.projectType).toBe("phd-thesis");
    expect(args.data.briefConfirmedAt).toBeInstanceOf(Date);
    expect(mocks.reserveAction).not.toHaveBeenCalled();
    expect(mocks.chargeAction).not.toHaveBeenCalled();
  });

  it("keeps guided and research projects in their own flows (Project.projectType is the source)", async () => {
    await saveBriefAction("p1", { ...emptyBrief(), project_type: "it-report" });
    expect(mocks.project.updateMany.mock.calls[0][0].data.projectType).toBe("general");

    mocks.project.findFirst.mockResolvedValue({ id: "p1", projectType: "it-report", briefJson: null, briefConfirmedAt: null });
    const result = await saveBriefAction("p1", { ...emptyBrief(), project_type: "masters-dissertation" });
    expect(result).toMatchObject({ ok: true, brief: { project_type: "it-report" } });
    expect(mocks.project.updateMany.mock.calls[1][0].data.projectType).toBe("it-report");
  });

  it("returns field errors for invalid values", async () => {
    const result = await saveBriefAction("p1", { institution: "x".repeat(500) });
    expect(result).toMatchObject({ ok: false, errors: { institution: expect.any(String) } });
    expect(mocks.project.updateMany).not.toHaveBeenCalled();
  });

  it("keeps the saved description of the work, whatever the form sends", async () => {
    mocks.project.findFirst.mockResolvedValue({ id: "p1", projectType: "case-study", briefJson: { ...emptyBrief(), own_work: "My case notes." }, briefConfirmedAt: null });
    const result = await saveBriefAction("p1", { ...emptyBrief(), institution: "UNILAG", own_work: "stale" });
    expect(result).toMatchObject({ ok: true, brief: { institution: "UNILAG", own_work: "My case notes." } });
  });
});

describe("saveOwnWorkAction", () => {
  it("saves the description alone, keeping the other details and their confirmation", async () => {
    const result = await saveOwnWorkAction("p1", "  I studied a cooperative in Ogun State.  ");
    expect(result).toEqual({ ok: true, text: "I studied a cooperative in Ogun State." });
    const args = mocks.project.updateMany.mock.calls[0][0];
    expect(args.where).toEqual({ id: "p1", userId: OWNER });
    expect(args.data.briefJson).toMatchObject({ institution: "University of Ibadan", own_work: "I studied a cooperative in Ogun State." });
    expect(args.data).not.toHaveProperty("briefConfirmedAt");
  });

  it("refuses other users' projects and over-long text", async () => {
    await expect(saveOwnWorkAction("p2", "text")).resolves.toMatchObject({ ok: false });
    await expect(saveOwnWorkAction("p1", "x".repeat(6001))).resolves.toEqual({ ok: false, message: BRIEF_COPY.warnings.tooLong });
    expect(mocks.project.updateMany).not.toHaveBeenCalled();
  });
});
