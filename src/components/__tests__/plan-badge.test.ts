import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ACCOUNT_MENU_COPY } from "@/lib/copy/plans";
import { PlanBadge } from "../plan-badge";

const render = (plan: string) => renderToStaticMarkup(createElement(PlanBadge, { plan }));

describe("plan badge on the account menu", () => {
  it("names the plan with a neutral, accent or gold tone", () => {
    expect(render("free")).toMatch(/data-plan="free"[^>]*bg-sunken[^>]*>Free</);
    expect(render("student")).toMatch(/data-plan="student"[^>]*bg-accent-soft[^>]*>Student</);
    expect(render("pro")).toMatch(/data-plan="pro"[^>]*bg-coin-tint[^>]*>Pro</);
  });

  it("falls back to the neutral tone for an unknown plan", () => {
    expect(render("legacy")).toContain("bg-sunken");
  });

  it("gives the menu button an accessible label with the plan", () => {
    expect(ACCOUNT_MENU_COPY.label("pro")).toBe("Account menu, Pro plan");
    expect(ACCOUNT_MENU_COPY.label("free")).toBe("Account menu, Free plan");
    expect(ACCOUNT_MENU_COPY.label("student")).toBe("Account menu, Student plan");
  });
});
