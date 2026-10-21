import { describe, expect, it } from "vitest";
import { can, STAFF_ROLES } from "../permissions";

describe("team permission", () => {
  it("is held only by the owner (Super Admin)", () => {
    expect(can("owner", "team")).toBe(true);
    for (const role of STAFF_ROLES) expect(can(role, "team")).toBe(false);
  });
  it("never offers the owner role to invitees", () => {
    expect(STAFF_ROLES).not.toContain("owner");
  });
});
