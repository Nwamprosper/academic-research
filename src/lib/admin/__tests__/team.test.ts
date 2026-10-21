import { beforeEach, describe, expect, it, vi } from "vitest";

const { store, fakeDb } = vi.hoisted(() => {
type Row = { id: string; email: string; role: string; invitedById: string; revokedAt: Date | null };
const store = { staff: new Map<string, Row>(), audits: [] as { action: string }[], emails: [] as string[], totpDeleted: 0 };

const fakeDb = {
  adminStaff: {
    findUnique: async ({ where }: { where: { email: string } }) => store.staff.get(where.email) ?? null,
    upsert: async ({ where, create, update }: { where: { email: string }; create: Omit<Row, "id" | "revokedAt">; update: Partial<Row> }) => {
      const row = store.staff.get(where.email);
      store.staff.set(where.email, row ? { ...row, ...update } : { id: where.email, revokedAt: null, ...create });
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
      const row = [...store.staff.values()].find((r) => r.id === where.id)!;
      store.staff.set(row.email, { ...row, ...data });
    },
  },
  user: { findFirst: async () => ({ id: "u1" }) },
  adminTotp: { deleteMany: async () => void store.totpDeleted++ },
};
return { store, fakeDb };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: fakeDb }));
vi.mock("@/lib/admin/audit", () => ({ recordAudit: async (_a: unknown, i: { action: string }) => void store.audits.push(i) }));
vi.mock("@/lib/email", () => ({ emailConfigured: () => true, sendPlainEmail: async (to: string) => void store.emails.push(to) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404"); }, redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/lib/session", () => ({ requireUser: async () => ({}) }));

import { adminRoleFor } from "../access";
import { changeStaffRole, inviteStaff, revokeStaff } from "../team";

const admin = { id: "owner1", email: "owner@x.com" };

beforeEach(() => {
  store.staff.clear();
  store.audits.length = 0;
  store.emails.length = 0;
  store.totpDeleted = 0;
  process.env.ADMIN_EMAILS = "owner@x.com";
  process.env.ADMIN_ROLES = "";
});

describe("admin team invite flow", () => {
  it("invites, emails, audits, and grants the role", async () => {
    expect(await adminRoleFor("Staff@X.com")).toBeNull();
    expect(await inviteStaff(admin, " Staff@X.com ", "support")).toEqual({ ok: true });
    expect(store.emails).toEqual(["staff@x.com"]);
    expect(store.audits.map((a) => a.action)).toEqual(["team.invite"]);
    expect(await adminRoleFor("Staff@X.com")).toBe("support");
  });

  it("rejects bad email, owner role, the Super Admin's own email and duplicates", async () => {
    expect(await inviteStaff(admin, "nope", "support")).toEqual({ ok: false, error: "EMAIL" });
    expect(await inviteStaff(admin, "a@x.com", "owner")).toEqual({ ok: false, error: "ROLE" });
    expect(await inviteStaff(admin, "owner@x.com", "viewer")).toEqual({ ok: false, error: "OWNER" });
    await inviteStaff(admin, "a@x.com", "viewer");
    expect(await inviteStaff(admin, "a@x.com", "viewer")).toEqual({ ok: false, error: "EXISTS" });
  });

  it("changes role, then revokes access and the authenticator", async () => {
    await inviteStaff(admin, "a@x.com", "viewer");
    expect(await changeStaffRole(admin, "a@x.com", "finance")).toEqual({ ok: true });
    expect(await adminRoleFor("a@x.com")).toBe("finance");
    expect(await changeStaffRole(admin, "a@x.com", "owner")).toEqual({ ok: false, error: "ROLE" });
    expect(await revokeStaff(admin, "a@x.com")).toEqual({ ok: true });
    expect(store.totpDeleted).toBe(1);
    expect(await adminRoleFor("a@x.com")).toBeNull();
    expect(await changeStaffRole(admin, "a@x.com", "viewer")).toEqual({ ok: false, error: "MISSING" });
  });

  it("lets a revoked person be invited again", async () => {
    await inviteStaff(admin, "a@x.com", "viewer");
    await revokeStaff(admin, "a@x.com");
    expect(await inviteStaff(admin, "a@x.com", "support")).toEqual({ ok: true });
    expect(await adminRoleFor("a@x.com")).toBe("support");
  });

  it("keeps the Super Admin as owner", async () => {
    expect(await adminRoleFor("owner@x.com")).toBe("owner");
  });
});
