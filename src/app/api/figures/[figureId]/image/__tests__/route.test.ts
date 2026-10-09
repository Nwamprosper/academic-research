import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  user: null as { id: string } | null,
  figure: { findFirst: vi.fn() },
  projectFile: { findFirst: vi.fn() },
  openBlob: vi.fn(),
  blobConfigured: vi.fn(() => true),
}));

vi.mock("@/lib/session", () => ({ getCurrentUser: async () => mocks.user }));
vi.mock("@/lib/db", () => ({ db: { figure: mocks.figure, projectFile: mocks.projectFile } }));
vi.mock("@/lib/uploads/blob", () => ({ openBlob: mocks.openBlob, blobConfigured: mocks.blobConfigured }));

import { GET } from "../route";

const OWNER = "owner1";
const figures = { fig1: { userId: OWNER, fileId: "file1" } } as Record<string, { userId: string; fileId: string }>;
const files = { file1: { userId: OWNER, blobPath: "figures/file1.png", mime: "image/png", bytes: 4 } } as Record<
  string,
  { userId: string; blobPath: string; mime: string; bytes: number }
>;

const call = (figureId: string) => GET(new Request("http://localhost"), { params: Promise.resolve({ figureId }) } as never);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = { id: OWNER };
  mocks.figure.findFirst.mockImplementation(async ({ where }: { where: { id: string; userId: string } }) => {
    const f = figures[where.id];
    return f && f.userId === where.userId ? { fileId: f.fileId } : null;
  });
  mocks.projectFile.findFirst.mockImplementation(async ({ where }: { where: { id: string; userId: string } }) => {
    const f = files[where.id];
    return f && f.userId === where.userId ? { blobPath: f.blobPath, mime: f.mime, bytes: f.bytes } : null;
  });
  mocks.openBlob.mockResolvedValue({ stream: new Blob([new Uint8Array([1, 2, 3, 4])]).stream(), size: 4 });
});

describe("GET /api/figures/[figureId]/image", () => {
  it("streams the image privately to its owner", async () => {
    const res = await call("fig1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.openBlob).toHaveBeenCalledWith("figures/file1.png");
  });

  it("refuses signed-out visitors", async () => {
    mocks.user = null;
    expect((await call("fig1")).status).toBe(401);
    expect(mocks.figure.findFirst).not.toHaveBeenCalled();
  });

  it("answers 404 to another user, without revealing the figure exists or opening the file", async () => {
    mocks.user = { id: "intruder" };
    const res = await call("fig1");
    expect(res.status).toBe(404);
    expect(mocks.figure.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "fig1", userId: "intruder" } }));
    expect(mocks.openBlob).not.toHaveBeenCalled();
    expect(await res.json()).toEqual(await (await call("missing")).json());
  });

  it("refuses files that are not PNG or JPEG images", async () => {
    files.file1.mime = "image/svg+xml";
    expect((await call("fig1")).status).toBe(404);
    files.file1.mime = "image/png";
    expect(mocks.openBlob).not.toHaveBeenCalled();
  });

  it("rejects malformed ids", async () => {
    expect((await call("x".repeat(41))).status).toBe(404);
    expect(mocks.figure.findFirst).not.toHaveBeenCalled();
  });
});
