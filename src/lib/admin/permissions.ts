/**
 * Admin roles. Only the owner exists at launch; the other roles are ready for when staff join
 * (set `ADMIN_ROLES=email:role,...`; anyone in ADMIN_EMAILS without a role is the owner).
 */
export const ADMIN_ROLES = ["owner", "support", "finance", "viewer"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export type Permission =
  | "view"
  | "money" // refunds, goodwill coins, re-fulfil
  | "settings" // prices, coin costs, flags, limits, legal and help content
  | "users" // suspend, reset sessions, resend verification
  | "support" // reply to tickets
  | "unmask" // reveal personal details
  | "trace" // watermark lookups
  | "groups"; // group review actions

const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  owner: ["view", "money", "settings", "users", "support", "unmask", "trace", "groups"],
  support: ["view", "support", "users"],
  finance: ["view", "money"],
  viewer: ["view"],
};

export function can(role: AdminRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function roleFor(email: string, rolesEnv = process.env.ADMIN_ROLES ?? ""): AdminRole {
  const target = email.trim().toLowerCase();
  for (const pair of rolesEnv.split(",")) {
    const [e, r] = pair.split(":").map((s) => s?.trim().toLowerCase());
    if (e === target && (ADMIN_ROLES as readonly string[]).includes(r ?? "")) return r as AdminRole;
  }
  return "owner";
}
