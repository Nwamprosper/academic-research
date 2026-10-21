import { describe, expect, it } from "vitest";
import { PACKAGE_DEFAULTS, PLAN_DEFAULTS } from "../defaults";
import type { PlanLimits } from "../logic";
import { listText, PLAN_ROW_KEYS, planFeatures, planRows, toPackageCard } from "../plan-features";

const plans = Object.values(PLAN_DEFAULTS) as unknown as PlanLimits[];
const [free, paid] = plans;
const texts = (rows: ReturnType<typeof planRows>, included: boolean) =>
  rows.flatMap((r) => r.items.filter((i) => i.included === included).map((i) => i.text));

describe("planRows", () => {
  it("gives both tiers the same rows in the same order, without topic limits", () => {
    for (const plan of plans) expect(planRows(plan, plans).map((r) => r.key)).toEqual(PLAN_ROW_KEYS);
    expect(PLAN_ROW_KEYS).toEqual(["coins", "documents", "uploads", "storage", "export", "extras"]);
  });

  it("describes Free: coins once, previews, one 5-slide deck and a marked PDF", () => {
    const rows = planRows(free, plans);
    expect(texts(rows, true)).toEqual(
      expect.arrayContaining([
        "1,050 coins once, when you join",
        "Full projects: preliminary pages and Chapter One",
        "IT (SIWES) reports: preliminary pages and Chapter One",
        "One PowerPoint presentation of up to 5 slides",
        "1 PDF file a month, up to 5 MB",
        "50 MB of storage",
        "PDF export with a light Free version mark",
      ]),
    );
    expect(texts(rows, false)).toEqual(
      expect.arrayContaining(["Masters dissertations and PhD theses", "Word (DOCX) export", "Citation export (BibTeX and RIS)", "Version history (the last 10 versions)"]),
    );
  });

  it("gives the paid tier everything", () => {
    const rows = planRows(paid, plans);
    expect(texts(rows, false)).toEqual([]);
    expect(texts(rows, true)).toEqual(
      expect.arrayContaining(["Coins from your packages, plans and top-ups", "Masters dissertations and PhD theses", "PowerPoint presentations", "3 GB of storage", "Word (DOCX) export"]),
    );
    expect(planFeatures(paid, plans)).toContain("Citation export (BibTeX and RIS)");
  });

  it("never mentions priority speed or topics", () => {
    for (const plan of plans) {
      const text = JSON.stringify(planRows(plan, plans)).toLowerCase();
      expect(text).not.toContain("priority");
      expect(text).not.toContain("topic");
    }
  });
});

describe("helpers", () => {
  it("joins lists", () => {
    expect(listText(["PDF"])).toBe("PDF");
    expect(listText(["PDF", "images", "DOCX"])).toBe("PDF, images and DOCX");
  });

  it("turns a package into a card", () => {
    const project = PACKAGE_DEFAULTS.find((p) => p.id === "project")!;
    expect(toPackageCard(project)).toEqual({ id: "project", name: expect.any(String), tagline: expect.any(String), price: "₦10,000", coins: "7,500 coins", monthly: false });
  });
});
