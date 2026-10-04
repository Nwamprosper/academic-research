import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLAN_DEFAULTS } from "@/lib/billing/defaults";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  canExport: vi.fn(),
  getPlanConfig: vi.fn(),
  generation: { findFirst: vi.fn() },
  project: { findFirst: vi.fn() },
  user: { updateMany: vi.fn() },
}));

vi.mock("@/lib/session", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/billing/gate", () => ({ canExport: mocks.canExport }));
vi.mock("@/lib/billing/config", () => ({ getPlanConfig: mocks.getPlanConfig }));
vi.mock("@/lib/db", () => ({ db: { generation: mocks.generation, project: mocks.project, user: mocks.user } }));

import { exportPdfAction, markFreeUpgradePromptShownAction, startUploadAction } from "../locked-features";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.generation.findFirst.mockResolvedValue({ id: "g1" });
  mocks.project.findFirst.mockResolvedValue({ id: "p1" });
});

describe("locked feature actions", () => {
  it("rejects PDF export on Free with EXPORT_LOCKED", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", plan: "free", planStatus: "active" });
    mocks.canExport.mockResolvedValue({ ok: false, reason: "EXPORT_LOCKED", message: "Upgrade to unlock export.", cost: 0 });
    await expect(exportPdfAction("g1")).resolves.toEqual({ ok: false, reason: "EXPORT_LOCKED", message: "Upgrade to unlock export." });
    expect(mocks.generation.findFirst).toHaveBeenCalledWith({ where: { id: "g1", userId: "u1" }, select: { id: true } });
  });

  it("allows export on paid plans and rejects a lapsed plan with NEED_UPGRADE", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", plan: "student", planStatus: "active" });
    mocks.canExport.mockResolvedValue({ ok: true, cost: 0 });
    await expect(exportPdfAction("g1")).resolves.toEqual({ ok: true });
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", plan: "student", planStatus: "lapsed" });
    mocks.canExport.mockResolvedValue({ ok: false, reason: "NEED_UPGRADE", message: "Renew to continue.", cost: 0 });
    await expect(exportPdfAction("g1")).resolves.toEqual({ ok: false, reason: "NEED_UPGRADE", message: "Renew to continue." });
  });

  it("rejects uploads with NEED_UPGRADE when the plan has no upload kinds", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", plan: "free", planStatus: "active" });
    mocks.getPlanConfig.mockResolvedValue({ ...PLAN_DEFAULTS.free, uploadKinds: [] });
    await expect(startUploadAction("p1")).resolves.toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
    mocks.getPlanConfig.mockResolvedValue(PLAN_DEFAULTS.free);
    await expect(startUploadAction("p1")).resolves.toMatchObject({ comingSoon: true });
    expect(mocks.project.findFirst).toHaveBeenCalledWith({ where: { id: "p1", userId: "u1" }, select: { id: true } });
  });

  it("rejects uploads on a lapsed paid plan, and says coming soon on an active one", async () => {
    mocks.getPlanConfig.mockResolvedValue(PLAN_DEFAULTS.student);
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", plan: "student", planStatus: "lapsed" });
    await expect(startUploadAction("p1")).resolves.toMatchObject({ reason: "NEED_UPGRADE" });
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", plan: "student", planStatus: "active" });
    await expect(startUploadAction("p1")).resolves.toMatchObject({ comingSoon: true });
  });

  it("does not reveal other users' outputs or projects", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "u2", plan: "pro", planStatus: "active" });
    mocks.generation.findFirst.mockResolvedValue(null);
    mocks.project.findFirst.mockResolvedValue(null);
    await expect(exportPdfAction("g1")).resolves.toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
    await expect(startUploadAction("p1")).resolves.toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
    expect(mocks.canExport).not.toHaveBeenCalled();
  });

  it("records the one-off upgrade screen only once", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "u1" });
    await markFreeUpgradePromptShownAction();
    expect(mocks.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", freeUpgradePromptAt: null },
      data: { freeUpgradePromptAt: expect.any(Date) },
    });
  });
});
