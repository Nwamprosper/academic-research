import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ACCOUNT_MENU_COPY, planName } from "@/lib/copy/plans";
import { PlanBadge } from "../plan-badge";

const render = (plan: string) => renderToStaticMarkup(createElement(PlanBadge, { plan }));

describe("plan badge on the account menu", () => {
  it("names the tier with a neutral or gold tone", () => {
    expect(render("free")).toMatch(/data-plan="free"[^>]*bg-sunken[^>]*>Free</);
    expect(render("paid")).toMatch(new RegExp(`data-plan="paid"[^>]*bg-coin-tint[^>]*>${planName("paid")}<`));
  });

  it("falls back to the neutral tone for an unknown plan", () => {
    expect(render("legacy")).toContain("bg-sunken");
  });

  it("gives the menu button an accessible label with the plan", () => {
    expect(ACCOUNT_MENU_COPY.label("free")).toBe("Account menu, Free plan");
    expect(ACCOUNT_MENU_COPY.label("paid")).toBe(`Account menu, ${planName("paid")} plan`);
  });
});
