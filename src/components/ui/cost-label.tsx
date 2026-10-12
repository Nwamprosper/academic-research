import type { ActionPrice } from "@/lib/billing/types";
import { COST_COPY } from "@/lib/copy/cost";

/** "12 coins" for an action's price; nothing when the action is blocked (the reason is shown instead). */
export function CostLabel({ price, className }: { price: ActionPrice; className?: string }) {
  if (price.blocked) return null;
  return <span className={className}>{COST_COPY.costs(price.coins)}</span>;
}
