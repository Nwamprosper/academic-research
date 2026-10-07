import { describe, expect, it } from "vitest";
import { ADMIN_IDLE_MS, ADMIN_MAX_MS, issueAdminToken, readAdminToken } from "../admin-cookie";
import { maskEmail, maskName, maskPhone } from "../mask";
import { can, roleFor } from "../permissions";
import {
  base32Decode,
  base32Encode,
  codeForStep,
  currentStep,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateSecret,
  hashRecoveryCode,
  verifyCode,
} from "../totp";

describe("totp", () => {
  it("matches the RFC 6238 SHA-1 test vector", () => {
    // RFC secret "12345678901234567890", T = 59 s → step 1 → 94287082 (8 digits) → 287082 (6 digits).
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(codeForStep(secret, 1)).toBe("287082");
  });

  it("round-trips base32", () => {
    const buf = Buffer.from([1, 2, 3, 250, 251, 252, 0, 9]);
    expect(base32Decode(base32Encode(buf))).toEqual(buf);
  });

  it("accepts the neighbouring step and refuses replays", () => {
    const secret = generateSecret();
    const now = Date.now();
    const step = currentStep(now);
    expect(verifyCode(secret, codeForStep(secret, step - 1), { now })).toBe(step - 1);
    expect(verifyCode(secret, codeForStep(secret, step), { now, lastUsedStep: step })).toBeNull();
    expect(verifyCode(secret, codeForStep(secret, step - 3), { now })).toBeNull();
    expect(verifyCode(secret, "abc", { now })).toBeNull();
  });

  it("encrypts secrets reversibly", () => {
    const secret = generateSecret();
    const stored = encryptSecret(secret);
    expect(stored).not.toContain(secret);
    expect(decryptSecret(stored)).toBe(secret);
  });

  it("normalises recovery codes before hashing", () => {
    const [code] = generateRecoveryCodes(1);
    expect(code).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    expect(hashRecoveryCode(code.toLowerCase().replace("-", " "))).toBe(hashRecoveryCode(code));
  });
});

describe("admin cookie", () => {
  it("is valid for its own user only, until idle or the 12-hour limit", () => {
    const now = 1_000_000_000_000;
    const token = issueAdminToken("u1", now);
    expect(readAdminToken(token, "u1", now + 1000)).not.toBeNull();
    expect(readAdminToken(token, "u2", now + 1000)).toBeNull();
    expect(readAdminToken(token, "u1", now + ADMIN_IDLE_MS + 1)).toBeNull();
    const refreshed = issueAdminToken("u1", now + ADMIN_MAX_MS - 1000, now);
    expect(readAdminToken(refreshed, "u1", now + ADMIN_MAX_MS + 1)).toBeNull();
  });

  it("rejects tampered tokens", () => {
    const token = issueAdminToken("u1");
    const [body, mac] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ u: "u2", iat: Date.now(), last: Date.now() })).toString("base64url");
    expect(readAdminToken(`${forged}.${mac}`, "u2")).toBeNull();
    expect(readAdminToken(`${body}.x${mac.slice(1)}`, "u1")).toBeNull();
  });
});

describe("masking", () => {
  it("hides most of each detail", () => {
    expect(maskEmail("adaeze@gmail.com")).toBe("a*****@gmail.com");
    expect(maskPhone("+2348012345678")).toBe("+234 *** *** 5678");
    expect(maskName("Ada Obi")).toBe("A** O**");
  });
});

describe("roles", () => {
  it("defaults to owner and limits other roles", () => {
    expect(roleFor("me@x.com", "")).toBe("owner");
    expect(roleFor("help@x.com", "help@x.com:support")).toBe("support");
    expect(can("owner", "money")).toBe(true);
    expect(can("support", "money")).toBe(false);
    expect(can("viewer", "view")).toBe(true);
  });
});
