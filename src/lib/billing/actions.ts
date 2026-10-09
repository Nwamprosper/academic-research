import type { OutputKind, SummaryFormat } from "@/lib/generation/types";
import type { ActionId } from "./defaults";
import type { ActionPrice, NextStepPricing } from "./types";

type PlanShape = { freeDocumentShort: boolean; documentPreview?: boolean };

/** The coin action for an output. Free plans write the short literature review and the IT report preview. */
export function actionForOutput(kind: OutputKind, format: SummaryFormat | undefined, plan: PlanShape): ActionId {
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
      return plan.documentPreview ? "it-report-preview" : "it-report";
    case "presentation":
      return "presentation";
    case "results":
      return "results-analysis";
    case "discussion":
      return "discussion";
  }
}

/** Groups per-action previews into the shape the next-step bar uses. */
export function toNextStepPricing(plan: { id: string } & PlanShape, prices: Record<string, ActionPrice>): NextStepPricing {
  return {
    plan: plan.id,
    "lit-review": prices[actionForOutput("lit-review", undefined, plan)],
    background: prices.background,
    summary: { basic: prices["summary-basic"], detailed: prices["summary-detailed"], academic: prices["summary-academic"] },
    qa: prices.qa,
    "it-report": prices[actionForOutput("it-report", undefined, plan)],
    presentation: prices.presentation,
    results: prices["results-analysis"],
    discussion: prices.discussion,
  };
}

/** Actions priced in the next-step bar. */
export function nextStepActions(plan: PlanShape): ActionId[] {
  return [
    actionForOutput("lit-review", undefined, plan),
    "background",
    "summary-basic",
    "summary-detailed",
    "summary-academic",
    "qa",
    actionForOutput("it-report", undefined, plan),
    "presentation",
    "results-analysis",
    "discussion",
  ];
}
