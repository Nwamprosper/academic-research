/** Matching a Flutterwave renewal charge to one of our monthly plans (pure; no database). */

export type RenewalCandidate = { id: string; packageId: string; processorPlanId: string | null };

export type RenewalMatch = { subscriptionId: string; exact: boolean } | null;

/**
 * Candidates are the customer's Flutterwave plans by email, newest first. The charge's payment plan must
 * be the one stored on the plan or, before it was linked, the one configured for its package. With no
 * plan match, a single candidate is still used (flagged as inexact) so a paying customer keeps the plan.
 */
export function matchRenewal(candidates: RenewalCandidate[], planId: string, planPackages: string[]): RenewalMatch {
  const exact = candidates.find((c) => (c.processorPlanId ? c.processorPlanId === planId : planPackages.includes(c.packageId)));
  if (exact) return { subscriptionId: exact.id, exact: true };
  if (candidates.length === 1) return { subscriptionId: candidates[0].id, exact: false };
  return null;
}
