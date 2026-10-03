import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  findFirst: vi.fn(),
  updateMany: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/db", () => ({
  db: { project: { findFirst: mocks.findFirst, updateMany: mocks.updateMany, deleteMany: mocks.deleteMany } },
}));

// Stored files are covered in uploads/__tests__/service.test.ts; here only the ownership scoping matters.
vi.mock("@/lib/uploads/service", () => ({
  deleteProjectWithFiles: async (userId: string, id: string) => (await mocks.deleteMany({ where: { id, userId } })).count,
}));

import { deleteProjectFromMenuAction, setProjectHiddenAction, setProjectPinnedAction } from "../project-menu";

const OWNER = "user-owner";
const updatedAt = new Date("2026-10-01T10:00:00Z");

/** Fake table: one project owned by OWNER; every query must carry the caller's user id. */
function seed() {
  const owns = (where: { id: string; userId: string }) => where.id === "p1" && where.userId === OWNER;
  mocks.findFirst.mockImplementation(async ({ where }) => (owns(where) ? { updatedAt } : null));
  mocks.updateMany.mockImplementation(async ({ where }) => ({ count: owns(where) ? 1 : 0 }));
  mocks.deleteMany.mockImplementation(async ({ where }) => ({ count: owns(where) ? 1 : 0 }));
}

beforeEach(() => {
  vi.clearAllMocks();
  seed();
});

describe("project menu actions", () => {
  it("pins a project the user owns, scoped by user id, keeping updatedAt", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: OWNER });
    await expect(setProjectPinnedAction("p1", true)).resolves.toEqual({ ok: true });
    const args = mocks.updateMany.mock.calls[0][0];
    expect(args.where).toEqual({ id: "p1", userId: OWNER });
    expect(args.data.pinnedAt).toBeInstanceOf(Date);
    expect(args.data.updatedAt).toBe(updatedAt);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("unpins and unhides by clearing the timestamp", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: OWNER });
    await setProjectPinnedAction("p1", false);
    await setProjectHiddenAction("p1", false);
    expect(mocks.updateMany.mock.calls[0][0].data.pinnedAt).toBeNull();
    expect(mocks.updateMany.mock.calls[1][0].data.hiddenAt).toBeNull();
  });

  it("refuses to pin, hide or delete another user's project", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "user-other" });
    await expect(setProjectPinnedAction("p1", true)).resolves.toEqual({ ok: false });
    await expect(setProjectHiddenAction("p1", true)).resolves.toEqual({ ok: false });
    await expect(deleteProjectFromMenuAction("p1")).resolves.toEqual({ ok: false });
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.deleteMany.mock.calls[0][0].where).toEqual({ id: "p1", userId: "user-other" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses signed-out callers without touching the database", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(setProjectPinnedAction("p1", true)).resolves.toEqual({ ok: false });
    await expect(deleteProjectFromMenuAction("p1")).resolves.toEqual({ ok: false });
    expect(mocks.findFirst).not.toHaveBeenCalled();
    expect(mocks.deleteMany).not.toHaveBeenCalled();
  });

  it("rejects malformed input", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: OWNER });
    await expect(setProjectPinnedAction("", true)).resolves.toEqual({ ok: false });
    await expect(setProjectHiddenAction("p1", "yes" as unknown as boolean)).resolves.toEqual({ ok: false });
    await expect(deleteProjectFromMenuAction(123 as unknown as string)).resolves.toEqual({ ok: false });
    expect(mocks.findFirst).not.toHaveBeenCalled();
    expect(mocks.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes a project the user owns", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: OWNER });
    await expect(deleteProjectFromMenuAction("p1")).resolves.toEqual({ ok: true });
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { id: "p1", userId: OWNER } });
  });
});
