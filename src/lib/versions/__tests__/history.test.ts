import { beforeEach, describe, expect, it, vi } from "vitest";
import { VERSIONS_COPY } from "@/lib/copy/versions";

const mocks = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  generation: { findFirst: vi.fn(), updateMany: vi.fn() },
  outputVersion: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), deleteMany: vi.fn() },
  getPlanConfig: vi.fn(),
}));

vi.mock("@/lib/db", () => {
  const db = {
    user: mocks.user,
    generation: mocks.generation,
    outputVersion: mocks.outputVersion,
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return { db };
});
vi.mock("@/lib/billing/config", () => ({ getPlanConfig: mocks.getPlanConfig }));

import { db } from "@/lib/db";
import { keepsVersions, listVersions, restoreVersion, snapshotOutput, VERSION_LIMIT } from "../history";

const USER = "user-1";
const updatedAt = new Date("2026-10-04T09:00:00Z");
const output = { id: "out1", status: "complete", content: "Current text here.", rawContent: "Current raw.", references: { entries: [] }, updatedAt };
const version = { content: "Older text.", rawContent: "Older raw.", references: { entries: [{ paperId: "p1" }] } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.findUnique.mockResolvedValue({ plan: "pro", planStatus: "active" });
  mocks.getPlanConfig.mockImplementation(async (plan: string) => ({ id: plan, versionHistory: plan === "pro" }));
  mocks.generation.findFirst.mockResolvedValue(output);
  mocks.generation.updateMany.mockResolvedValue({ count: 1 });
  mocks.outputVersion.create.mockResolvedValue({});
  mocks.outputVersion.findMany.mockResolvedValue([]);
  mocks.outputVersion.findFirst.mockResolvedValue(version);
  mocks.outputVersion.deleteMany.mockResolvedValue({ count: 0 });
});

describe("keepsVersions", () => {
  it("is true on Pro only, and not when the plan has lapsed", async () => {
    expect(await keepsVersions(USER)).toBe(true);
    mocks.user.findUnique.mockResolvedValue({ plan: "student", planStatus: "active" });
    expect(await keepsVersions(USER)).toBe(false);
    mocks.user.findUnique.mockResolvedValue({ plan: "free", planStatus: "active" });
    expect(await keepsVersions(USER)).toBe(false);
    mocks.user.findUnique.mockResolvedValue({ plan: "pro", planStatus: "lapsed" });
    expect(await keepsVersions(USER)).toBe(false);
  });
});

describe("snapshotOutput", () => {
  it("stores the version and deletes all but the newest ten", async () => {
    mocks.outputVersion.findMany.mockResolvedValue([{ id: "v-old-1" }, { id: "v-old-2" }]);
    await snapshotOutput(db as never, {
      userId: USER,
      generationId: "out1",
      content: "Text",
      rawContent: null,
      references: null,
      reason: "rewrite",
      section: "chapter-2",
    });
    expect(mocks.outputVersion.create.mock.calls[0][0].data).toMatchObject({
      userId: USER,
      generationId: "out1",
      content: "Text",
      reason: "rewrite",
      section: "chapter-2",
    });
    expect(mocks.outputVersion.findMany.mock.calls[0][0]).toMatchObject({
      where: { generationId: "out1" },
      orderBy: { createdAt: "desc" },
      skip: VERSION_LIMIT,
    });
    expect(mocks.outputVersion.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["v-old-1", "v-old-2"] } } });
  });

  it("deletes nothing while under the limit", async () => {
    await snapshotOutput(db as never, { userId: USER, generationId: "out1", content: "Text", rawContent: null, references: null, reason: "restore" });
    expect(mocks.outputVersion.create.mock.calls[0][0].data.section).toBeNull();
    expect(mocks.outputVersion.deleteMany).not.toHaveBeenCalled();
  });
});

describe("listVersions", () => {
  it("returns the newest versions with word counts", async () => {
    const createdAt = new Date();
    mocks.outputVersion.findMany.mockResolvedValue([{ id: "v1", reason: "restore", section: null, createdAt, content: "one two three" }]);
    const rows = await listVersions(USER, "out1");
    expect(rows).toEqual([{ id: "v1", reason: "restore", section: null, createdAt, words: 3 }]);
    expect(mocks.outputVersion.findMany.mock.calls[0][0]).toMatchObject({ where: { userId: USER, generationId: "out1" }, take: VERSION_LIMIT });
  });
});

describe("restoreVersion", () => {
  it("puts the version back and keeps the replaced text as a version", async () => {
    expect(await restoreVersion(USER, "out1", "v1")).toEqual({ ok: true });
    const update = mocks.generation.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: "out1", updatedAt });
    expect(update.data).toMatchObject({ content: "Older text.", rawContent: "Older raw.", references: version.references });
    expect(mocks.outputVersion.create.mock.calls[0][0].data).toMatchObject({
      generationId: "out1",
      content: "Current text here.",
      rawContent: "Current raw.",
      reason: "restore",
    });
  });

  it("is locked on other plans", async () => {
    mocks.user.findUnique.mockResolvedValue({ plan: "student", planStatus: "active" });
    expect(await restoreVersion(USER, "out1", "v1")).toEqual({ ok: false, message: VERSIONS_COPY.locked, upgrade: true });
    expect(mocks.generation.updateMany).not.toHaveBeenCalled();
  });

  it("refuses a version that is not the user's", async () => {
    mocks.outputVersion.findFirst.mockResolvedValue(null);
    expect(await restoreVersion(USER, "out1", "v9")).toEqual({ ok: false, message: VERSIONS_COPY.notFound });
  });

  it("refuses an output that is still being written", async () => {
    mocks.generation.findFirst.mockResolvedValue({ ...output, status: "running" });
    expect(await restoreVersion(USER, "out1", "v1")).toEqual({ ok: false, message: VERSIONS_COPY.notFound });
  });

  it("reports a busy output when it changed meanwhile, without keeping a version", async () => {
    mocks.generation.updateMany.mockResolvedValue({ count: 0 });
    expect(await restoreVersion(USER, "out1", "v1")).toEqual({ ok: false, message: VERSIONS_COPY.busy });
    expect(mocks.outputVersion.create).not.toHaveBeenCalled();
  });
});
