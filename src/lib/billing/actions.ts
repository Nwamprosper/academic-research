import type { OutputKind, SummaryFormat } from "@/lib/generation/types";
import type { ActionId } from "./defaults";
import type { ActionPrice, NextStepPricing } from "./types";

/** The coin action for an output. Free plans draft the short literature review. */
export function actionForOutput(
  kind: OutputKind,
  format: SummaryFormat | undefined,
  plan: { freeDocumentShort: boolean },
): ActionId {
  switch (kind) {
    case "lit-review":
      return plan.freeDocumentShort ? "lit-review-short" : "lit-review";
    case "background":
      return "background";
    case "summary":
      return `summary-${format ?? "basic"}`;
    case "qa":
      return "qa";
    case "it-report":
      return "it-report";
    case "presentation":
      return "presentation";
  }
}

/** Groups per-action previews into the shape the next-step bar uses. */
export function toNextStepPricing(
  plan: { id: string; freeDocumentShort: boolean },
  prices: Record<string, ActionPrice>,
): NextStepPricing {
  return {
    plan: plan.id,
    "lit-review": prices[actionForOutput("lit-review", undefined, plan)],
    background: prices.background,
    summary: { basic: prices["summary-basic"], detailed: prices["summary-detailed"], academic: prices["summary-academic"] },
    qa: prices.qa,
    "it-report": prices["it-report"],
    presentation: prices.presentation,
  };
}

/** Actions priced in the next-step bar. */
export function nextStepActions(plan: { freeDocumentShort: boolean }): ActionId[] {
  return [
    actionForOutput("lit-review", undefined, plan),
    "background",
    "summary-basic",
    "summary-detailed",
    "summary-academic",
    "qa",
    "it-report",
    "presentation",
  ];
}
