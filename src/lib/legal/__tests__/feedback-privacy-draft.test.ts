import { describe, expect, it } from "vitest";
import { ANALYTICS_RETENTION_MONTHS } from "@/lib/analytics/events";
import { FEEDBACK_PRIVACY_DRAFT } from "../feedback-privacy-draft";
import { LEGAL_V1_1 } from "../v1-1";

const all = FEEDBACK_PRIVACY_DRAFT.map((e) => e.text).join("\n");

describe("feedback privacy wording (draft for the next version)", () => {
  it("targets sections that exist in the 1.1 policy", () => {
    for (const entry of FEEDBACK_PRIVACY_DRAFT.filter((e) => e.placement !== "new section")) {
      expect(LEGAL_V1_1.privacy.body).toContain(`## ${entry.section}`);
    }
  });

  it("states the analytics retention the cleanup job enforces", () => {
    expect(all).toContain(`Product events: ${ANALYTICS_RETENTION_MONTHS} months, then deleted`);
  });

  it("covers consent, search visibility, deletion and the no-rewards rule", () => {
    expect(all).toMatch(/public and may appear in search results/);
    expect(all).toMatch(/Nothing is created until you confirm/);
    expect(all).toMatch(/When you delete a post, its page is removed/);
    expect(all).toMatch(/never offer coins, discounts or upgrades/);
    expect(all).toMatch(/without analytics or advertising cookies/);
  });

  it("has no unfilled placeholders and no accuracy promises", () => {
    expect(all).not.toMatch(/\{\w+\}|\[[A-Z][^\]]*\]/);
    expect(all).not.toMatch(/100\s?%|guarantee/i);
  });
});
