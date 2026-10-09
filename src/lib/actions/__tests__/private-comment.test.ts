import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  user: null as { id: string; email: string | null } | null,
  enabled: true,
  allowed: true,
  createTicket: vi.fn(async () => ({ id: "t1" })),
  takeRateHit: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/flags", () => ({ isEnabled: async () => mocks.enabled }));
vi.mock("@/lib/help/service", () => ({ voteArticle: vi.fn() }));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => mocks.user }));
vi.mock("@/lib/support/tickets", () => ({ createTicket: mocks.createTicket, addUserMessage: vi.fn() }));
vi.mock("@/lib/uploads/blob", () => ({ blobConfigured: () => false, writeBlob: vi.fn() }));
vi.mock("@/lib/security/rate-limit", () => ({ takeRateHit: mocks.takeRateHit }));
vi.mock("@/lib/security/request", () => ({ requestIpHash: async () => "iphash" }));

import { privateCommentAction } from "../help";

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

async function submit(fields: Record<string, string>): Promise<string> {
  try {
    await privateCommentAction(form(fields));
  } catch (e) {
    return (e as Error).message.replace("REDIRECT ", "");
  }
  throw new Error("expected a redirect");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = null;
  mocks.enabled = true;
  mocks.takeRateHit.mockImplementation(async () => mocks.allowed);
  mocks.allowed = true;
});

describe("privateCommentAction", () => {
  it("saves a visitor's comment as a private feedback ticket, email optional", async () => {
    expect(await submit({ kind: "bug", body: "The export button does nothing." })).toBe("/help?comment=sent#private-comment");
    expect(mocks.takeRateHit).toHaveBeenCalledWith("privateComment", "iphash");
    expect(mocks.createTicket).toHaveBeenCalledWith({
      userId: null,
      contactEmail: null,
      category: "feedback",
      subject: "Private comment: bug",
      body: "The export button does nothing.",
    });
  });

  it("links a signed-in user's comment to the account and its email", async () => {
    mocks.user = { id: "u1", email: "ada@example.com" };
    await submit({ kind: "suggestion", body: "Please add Vancouver style.", email: "other@example.com" });
    expect(mocks.takeRateHit).toHaveBeenCalledWith("privateComment", "u1");
    expect(mocks.createTicket).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1", contactEmail: "ada@example.com", subject: "Private comment: suggestion" }));
  });

  it("refuses an unknown kind, an empty comment or a bad email", async () => {
    expect(await submit({ kind: "rant", body: "Something long enough" })).toBe("/help?comment=MISSING#private-comment");
    expect(await submit({ kind: "bug", body: "  " })).toBe("/help?comment=MISSING#private-comment");
    expect(await submit({ kind: "bug", body: "Something long enough", email: "not-an-email" })).toBe("/help?comment=EMAIL#private-comment");
    expect(mocks.createTicket).not.toHaveBeenCalled();
  });

  it("stops at the rate limit and when the support desk is paused", async () => {
    mocks.allowed = false;
    expect(await submit({ kind: "bug", body: "Something long enough" })).toBe("/help?comment=LIMIT#private-comment");
    mocks.enabled = false;
    expect(await submit({ kind: "bug", body: "Something long enough" })).toBe("/help?comment=PAUSED#private-comment");
    expect(mocks.createTicket).not.toHaveBeenCalled();
  });
});
