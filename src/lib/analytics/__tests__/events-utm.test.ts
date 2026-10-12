import { describe, expect, it } from "vitest";
import { ANALYTICS_EVENTS, CLIENT_EVENTS, cleanPath, cleanProps, isAnalyticsEvent } from "../events";
import { cleanUtmValue, readUtm, withUtm } from "../utm";

describe("event names", () => {
  it("covers the eight feedback and sharing events plus the six navigation and cost events", () => {
    expect(ANALYTICS_EVENTS).toHaveLength(14);
    expect(isAnalyticsEvent("share_page_visited")).toBe(true);
    expect(isAnalyticsEvent("page_view")).toBe(false);
  });

  it("lets the browser send only prompt and share steps", () => {
    expect(CLIENT_EVENTS).not.toContain("comment_posted");
    expect(CLIENT_EVENTS).not.toContain("share_page_visited");
    for (const name of CLIENT_EVENTS) expect(isAnalyticsEvent(name)).toBe(true);
  });
});

describe("cleanProps", () => {
  it("keeps short flat values and drops content-sized or nested data", () => {
    expect(
      cleanProps({ stars: 5, platform: "whatsapp", topicIncluded: false, query: "x".repeat(200), doc: { text: "secret" }, list: [1], "bad key": 1, nan: Number.NaN }),
    ).toEqual({ stars: 5, platform: "whatsapp", topicIncluded: false });
  });

  it("caps the number of values and rejects non-objects", () => {
    const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(cleanProps(many)!)).toHaveLength(8);
    expect(cleanProps("text")).toBeNull();
    expect(cleanProps([1, 2])).toBeNull();
    expect(cleanProps({})).toBeNull();
  });
});

describe("cleanPath", () => {
  it("keeps same-site paths without query or hash", () => {
    expect(cleanPath("/reset-password?token=abc#x")).toBe("/reset-password");
    expect(cleanPath("/share/abc-123")).toBe("/share/abc-123");
  });

  it("refuses other sites and non-paths", () => {
    expect(cleanPath("//evil.example/x")).toBeNull();
    expect(cleanPath("https://evil.example")).toBeNull();
    expect(cleanPath(42)).toBeNull();
  });
});

describe("UTM tagging", () => {
  it("adds UTM parameters and keeps the rest of the link", () => {
    const url = withUtm("https://libresci.com/share/lit-review-abc?ref=1#top", { source: "WhatsApp", medium: "social share", campaign: "share_card" });
    const u = new URL(url);
    expect(u.searchParams.get("utm_source")).toBe("whatsapp");
    expect(u.searchParams.get("utm_medium")).toBe("social-share");
    expect(u.searchParams.get("utm_campaign")).toBe("share_card");
    expect(u.searchParams.get("ref")).toBe("1");
    expect(u.hash).toBe("#top");
  });

  it("replaces old UTM values and drops empty ones", () => {
    const url = withUtm("https://libresci.com/?utm_source=old&utm_content=x", { source: "x", medium: "social", campaign: "share", content: "" });
    const u = new URL(url);
    expect(u.searchParams.get("utm_source")).toBe("x");
    expect(u.searchParams.has("utm_content")).toBe(false);
  });

  it("cleans arrival values so nothing personal fits through", () => {
    expect(cleanUtmValue("  Jane.Doe@mail.com ")).toBe("jane-doe-mail-com");
    expect(cleanUtmValue("")).toBeNull();
    expect(cleanUtmValue("x".repeat(100))).toHaveLength(60);
    expect(readUtm(new URLSearchParams("utm_source=X&utm_medium=Social&utm_campaign=Launch%202026"))).toEqual({
      utmSource: "x",
      utmMedium: "social",
      utmCampaign: "launch-2026",
    });
    expect(readUtm({ utm_source: ["facebook", "x"] }).utmSource).toBe("facebook");
  });
});
