import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyBrief } from "@/lib/brief/schema";
import { OUTPUT_COPY } from "@/lib/copy";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  project: { findFirst: vi.fn(), updateMany: vi.fn() },
}));

vi.mock("@/lib/session", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/db", () => ({ db: { project: mocks.project } }));

import { setCitationStyleAction } from "../citation-style";

const OWNER = "user-1";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({ id: OWNER, plan: "student" });
  mocks.project.findFirst.mockImplementation(async ({ where }) =>
    where.id === "p1" && where.userId === OWNER ? { id: "p1", briefJson: null } : null,
  );
  mocks.project.updateMany.mockResolvedValue({ count: 1 });
});

describe("setCitationStyleAction", () => {
  it("switches the project to Harvard and back to APA", async () => {
    await expect(setCitationStyleAction("p1", "harvard")).resolves.toEqual({ ok: true, style: "harvard" });
    expect(mocks.project.updateMany).toHaveBeenLastCalledWith({ where: { id: "p1", userId: OWNER }, data: { citationStyle: "harvard" } });
    await expect(setCitationStyleAction("p1", "apa")).resolves.toEqual({ ok: true, style: "apa" });
    expect(mocks.project.updateMany).toHaveBeenLastCalledWith({ where: { id: "p1", userId: OWNER }, data: { citationStyle: "apa" } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/projects/p1", "layout");
  });

  it("keeps a saved brief in step with the chosen style", async () => {
    mocks.project.findFirst.mockResolvedValue({ id: "p1", briefJson: { ...emptyBrief(), institution: "UNILAG" } });
    await setCitationStyleAction("p1", "harvard");
    expect(mocks.project.updateMany.mock.calls[0][0].data).toEqual({
      citationStyle: "harvard",
      briefJson: { ...emptyBrief(), institution: "UNILAG", citation_style: "harvard" },
    });
  });

  it("rejects unknown styles, other people's projects and signed-out callers without writing", async () => {
    await expect(setCitationStyleAction("p1", "turabian")).resolves.toEqual({ ok: false, message: OUTPUT_COPY.styleFailed });
    await expect(setCitationStyleAction("p2", "apa")).resolves.toEqual({ ok: false, message: OUTPUT_COPY.errors.projectNotFound });
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(setCitationStyleAction("p1", "apa")).resolves.toMatchObject({ ok: false });
    expect(mocks.project.updateMany).not.toHaveBeenCalled();
  });
});
