import { describe, expect, it } from "vitest";
import { PROMPT_RULES_DEFAULTS as RULES, parseFeedbackValue, formatReviewSitesText, parseReviewSitesText } from "../config-schema";
import { decidePrompt, isLowRating, offersReviewSites, type PromptStateLike } from "../prompt";

const now = new Date("2026-10-09T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
const base: PromptStateLike = { successCount: 1, lastPromptAt: null, lastRatingAt: null, dismissals: 0, promptsOff: false };
const show = (s: Partial<PromptStateLike> | null, rules = RULES) => decidePrompt(s ? { ...base, ...s } : null, rules, now);

describe("decidePrompt", () => {
  it("asks after the first success, not before", () => {
    expect(show({})).toEqual({ show: true });
    expect(show({ successCount: 0 })).toEqual({ show: false, reason: "not-enough" });
    expect(show(null)).toEqual({ show: false, reason: "not-enough" });
  });

  it("Quiet mode and the master switch always win", () => {
    expect(show({ promptsOff: true })).toEqual({ show: false, reason: "quiet" });
    expect(show({}, { ...RULES, enabled: false })).toEqual({ show: false, reason: "off" });
  });

  it("waits 60 days after a rating", () => {
    expect(show({ lastRatingAt: daysAgo(59) })).toEqual({ show: false, reason: "rated" });
    expect(show({ lastRatingAt: daysAgo(60), lastPromptAt: daysAgo(60), successCount: 3 })).toEqual({ show: true });
  });

  it("after Not now needs 3 more successes and 7 days", () => {
    const asked = { lastPromptAt: daysAgo(10), dismissals: 1 };
    expect(show({ ...asked, successCount: 2 })).toEqual({ show: false, reason: "not-enough" });
    expect(show({ ...asked, successCount: 3, lastPromptAt: daysAgo(6) })).toEqual({ show: false, reason: "cooldown" });
    expect(show({ ...asked, successCount: 3 })).toEqual({ show: true });
  });

  it("stops for good at the dismissal limit", () => {
    expect(show({ dismissals: 3, successCount: 99, lastPromptAt: daysAgo(99) })).toEqual({ show: false, reason: "dismissed" });
  });
});

describe("stars", () => {
  it("1 to 3 are private feedback, 4 and 5 may see review sites", () => {
    expect([1, 2, 3].every(isLowRating)).toBe(true);
    expect([4, 5].some(isLowRating)).toBe(false);
    expect([3, 4].map(offersReviewSites)).toEqual([false, true]);
  });
});

describe("review sites setting", () => {
  it("defaults to none, accepts https links, refuses http and more than five", () => {
    expect(parseFeedbackValue("reviewSites", [])).toEqual([]);
    expect(parseFeedbackValue("reviewSites", [{ name: "Trustpilot", url: "https://trustpilot.com/review/x" }])).toHaveLength(1);
    expect(parseFeedbackValue("reviewSites", [{ name: "X", url: "http://x.com" }])).toBeNull();
    expect(parseFeedbackValue("reviewSites", Array(6).fill({ name: "X", url: "https://x.com" }))).toBeNull();
  });

  it("round-trips through the admin text box", () => {
    const sites = [{ name: "Trustpilot", url: "https://trustpilot.com/review/x" }];
    expect(parseReviewSitesText(formatReviewSitesText(sites))).toEqual(sites);
  });
});
