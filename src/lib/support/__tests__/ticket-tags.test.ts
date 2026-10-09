import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  create: vi.fn(async () => ({ id: "t1" })),
  audienceTags: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    supportTicket: { create: mocks.create },
    user: { findUnique: async () => null },
  },
}));
vi.mock("@/lib/feedback/audience", () => ({ audienceTags: mocks.audienceTags }));
vi.mock("@/lib/email", () => ({ emailConfigured: () => false, sendPlainEmail: vi.fn() }));
vi.mock("@/lib/admin/access", () => ({ adminEmails: () => [] }));

import { createTicket } from "../tickets";

beforeEach(() => vi.clearAllMocks());

describe("ticket plan and region tags", () => {
  it("tags a signed-in user's ticket with the internal plan and region", async () => {
    mocks.audienceTags.mockResolvedValue({ plan: "student", region: "INTL" });
    await createTicket({ userId: "u1", category: "feedback", subject: "Private comment: bug", body: "Broken" });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ category: "feedback", plan: "student", region: "INTL" }) }));
  });

  it("leaves visitors untagged, and never fails the ticket because of tagging", async () => {
    await createTicket({ userId: null, category: "feedback", subject: "Private comment: idea", body: "Idea" });
    expect(mocks.audienceTags).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ plan: null, region: null }) }));

    mocks.audienceTags.mockRejectedValue(new Error("db down"));
    await createTicket({ userId: "u2", category: "other", subject: "Hello", body: "Hi" });
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ plan: null, region: null }) }));
  });
});
