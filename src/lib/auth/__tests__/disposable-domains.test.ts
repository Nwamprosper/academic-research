import { describe, expect, it } from "vitest";
import { DISPOSABLE_DOMAINS, isDisposableEmail } from "../disposable-domains";

describe("isDisposableEmail", () => {
  it("blocks common disposable domains, case-insensitively", () => {
    expect(isDisposableEmail("someone@mailinator.com")).toBe(true);
    expect(isDisposableEmail("Someone@YOPMAIL.COM")).toBe(true);
    expect(isDisposableEmail("a@guerrillamail.com")).toBe(true);
  });

  it("blocks subdomains of disposable domains", () => {
    expect(isDisposableEmail("a@inbox.mailinator.com")).toBe(true);
  });

  it("allows ordinary and university addresses", () => {
    expect(isDisposableEmail("ada@gmail.com")).toBe(false);
    expect(isDisposableEmail("ada@unn.edu.ng")).toBe(false);
    expect(isDisposableEmail("ada@outlook.com")).toBe(false);
    // A domain that merely contains a listed name is not blocked.
    expect(isDisposableEmail("ada@notmailinator.com")).toBe(false);
  });

  it("handles malformed input", () => {
    expect(isDisposableEmail("no-at-sign")).toBe(false);
    expect(isDisposableEmail("a@")).toBe(false);
  });

  it("lists at least 150 domains, all lower case", () => {
    expect(DISPOSABLE_DOMAINS.size).toBeGreaterThanOrEqual(150);
    for (const domain of DISPOSABLE_DOMAINS) expect(domain).toBe(domain.toLowerCase());
  });
});
