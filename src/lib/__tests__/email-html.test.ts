import { describe, expect, it } from "vitest";
import { textToHtml, validSender } from "../email-html";

describe("validSender", () => {
  it("accepts plain and named addresses", () => {
    expect(validSender("info@libresci.com")).toBe(true);
    expect(validSender("Libresci <info@libresci.com>")).toBe(true);
  });
  it("rejects the malformed values", () => {
    for (const bad of ["info.libresci.com", "", undefined, "info@libresci", "a b@c.com", "Libresci <info.libresci.com>"]) expect(validSender(bad)).toBe(false);
  });
});

describe("textToHtml", () => {
  it("escapes markup, keeps paragraphs and turns the first link into a button", () => {
    const html = textToHtml("Hi <b>\n\nOpen https://libresci.com/reset?a=1&b=2 now.\n\nBye");
    expect(html).toContain("&lt;b&gt;");
    expect(html).not.toContain("<b>");
    expect(html).toContain('width=device-width');
    expect(html).toContain('href="https://libresci.com/reset?a=1&amp;b=2"');
    expect(html.match(/<p /g)?.length).toBeGreaterThanOrEqual(4);
  });
});
