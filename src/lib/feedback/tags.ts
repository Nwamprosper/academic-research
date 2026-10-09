/**
 * Internal plan and region tags on ratings, analytics events and (later) support chats, used to compare
 * satisfaction by plan and country. Never shown publicly.
 */
export type PlanTag = "free" | "package" | "student" | "pro";
export type RegionTag = "NG" | "INTL" | "unknown";
export type AudienceTags = { plan: PlanTag; region: RegionTag };

/** A running international plan names the tier; any other paid access (packages, group seats) is "package". */
export function planTag(plan: string, subscriptionPackageId: string | null): PlanTag {
  if (subscriptionPackageId === "intl_pro") return "pro";
  if (subscriptionPackageId === "intl_student") return "student";
  return plan === "paid" ? "package" : "free";
}

export function regionTag(region: string | null): RegionTag {
  return region === "NG" || region === "INTL" ? region : "unknown";
}
