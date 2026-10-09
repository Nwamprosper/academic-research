import { describe, expect, it, vi } from "vitest";
import { PRICING_DEFAULTS } from "@/lib/billing/defaults";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing/config", () => ({
  getPricing: async () => PRICING_DEFAULTS,
  getPlanConfig: async () => ({ freeWallet: 1050, slideCap: 5 }),
  getPackages: async () =>
    ["siwes", "seminar", "project", "intl_student", "intl_pro"].map((id) => ({ id, priceMinor: 100_000, currency: "NGN", coins: 1000, kind: "package", active: true })),
}));
vi.mock("@/lib/export/service", () => ({ EXPORT_TTL_MS: 30 * 24 * 60 * 60 * 1000 }));

import { fillFacts, loadHelpFacts } from "@/lib/help/facts";
import { LEGAL_DRAFTS } from "../drafts";
import { BUSINESS, LEGAL_V1_1, missingBusinessDetails } from "../v1-1";

describe("version 1.1 of the Terms and Privacy Policy", () => {
  it("fills every {placeholder} from the live facts", async () => {
    const facts = await loadHelpFacts();
    for (const doc of Object.values(LEGAL_V1_1)) {
      for (const text of [doc.summary, doc.body]) expect(fillFacts(text, facts)).not.toMatch(/\{[a-zA-Z_.]+\}/);
      expect(doc.changeLog).not.toMatch(/\{[a-zA-Z_.]+\}/);
    }
    expect(fillFacts("{noticeDays} {lapseDays} {chatMonths}", facts)).toBe("14 60 12");
  });

  it("keeps the section numbering of 1.0, so links to sections still work", () => {
    for (const type of ["terms", "privacy"] as const) {
      const headings = (body: string) => body.match(/^## .+$/gm)?.map((h) => h.replace(/^## (\d+)\..*$/, "$1"));
      expect(headings(LEGAL_V1_1[type].body)).toEqual(headings(LEGAL_DRAFTS[type].body));
    }
  });

  it("uses the libresci.com contact addresses and states the notice period and retention", () => {
    expect(LEGAL_V1_1.terms.body).toContain("support@libresci.com");
    expect(LEGAL_V1_1.privacy.body).toContain("privacy@libresci.com");
    expect(LEGAL_V1_1.terms.body).toMatch(/at least \{noticeDays\} days before it takes effect/);
    expect(LEGAL_V1_1.privacy.body).not.toMatch(/\[(?:period|state the period|list providers)/i);
  });

  it("reports the business details still to be filled in", () => {
    const placeholders = Object.values(BUSINESS).filter((v) => /^\[.*\]$/.test(v)).length;
    expect(missingBusinessDetails()).toHaveLength(placeholders);
  });
});
