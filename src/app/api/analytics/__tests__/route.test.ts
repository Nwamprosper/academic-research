import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  limited: false,
  trackEvent: vi.fn(async () => true),
  takeRateHit: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: async () => mocks.session }));
vi.mock("@/lib/analytics/track", () => ({ trackEvent: mocks.trackEvent }));
vi.mock("@/lib/security/rate-limit", () => ({ takeRateHit: mocks.takeRateHit }));
vi.mock("@/lib/security/request", () => ({ requestIpHash: async () => "iphash" }));

import { POST } from "../route";

const post = (body: unknown, type = "application/json") =>
  POST(new Request("http://localhost/api/analytics", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session = null;
  mocks.limited = false;
  mocks.takeRateHit.mockImplementation(async () => !mocks.limited);
});

describe("POST /api/analytics", () => {
  it("records a client event for a signed-in user, with UTM from the landing page", async () => {
    mocks.session = { user: { id: "u1" } };
    const res = await post({ name: "star_selected", props: { stars: 4 }, path: "/projects/p1", utm: "?utm_source=WhatsApp" });
    expect(res.status).toBe(204);
    expect(mocks.takeRateHit).toHaveBeenCalledWith("analytics", "u1");
    expect(mocks.trackEvent).toHaveBeenCalledWith("star_selected", {
      userId: "u1",
      props: { stars: 4 },
      path: "/projects/p1",
      utm: { utmSource: "whatsapp", utmMedium: null, utmCampaign: null },
    });
  });

  it("records signed-out events without an identifier, rate-limited by network", async () => {
    await post({ name: "share_cancelled" });
    expect(mocks.takeRateHit).toHaveBeenCalledWith("analytics", "iphash");
    expect(mocks.trackEvent).toHaveBeenCalledWith("share_cancelled", expect.objectContaining({ userId: null }));
  });

  it("refuses server-only and unknown events", async () => {
    expect((await post({ name: "comment_posted" })).status).toBe(400);
    expect((await post({ name: "page_view" })).status).toBe(400);
    expect(mocks.trackEvent).not.toHaveBeenCalled();
  });

  it("refuses non-JSON bodies", async () => {
    expect((await post({ name: "prompt_shown" }, "text/plain")).status).toBe(415);
  });

  it("drops events quietly once the rate limit is reached", async () => {
    mocks.limited = true;
    expect((await post({ name: "prompt_shown" })).status).toBe(204);
    expect(mocks.trackEvent).not.toHaveBeenCalled();
  });
});
