import { describe, expect, it } from "vitest";
import { cleanText } from "../clean-text";

describe("cleanText", () => {
  it("removes NUL and control characters but keeps tab/newline/CR", () => {
    expect(cleanText("a\u0000b\u0001c\td\ne\rf")).toBe("abc\td\ne\rf");
  });

  it("replaces lone surrogates and keeps valid pairs", () => {
    expect(cleanText("x\uD800y")).toBe("x�y");
    expect(cleanText("😀")).toBe("😀");
  });
});
