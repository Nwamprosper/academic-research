import { describe, expect, it } from "vitest";
import { joinDictation } from "../use-dictation";

describe("joinDictation", () => {
  it("uses the spoken words alone when the field was empty", () => {
    expect(joinDictation("", "  sleep and   memory ")).toBe("sleep and memory");
  });

  it("appends to existing text with a single space", () => {
    expect(joinDictation("effects of", "sleep on memory")).toBe("effects of sleep on memory");
    expect(joinDictation("effects of ", "sleep")).toBe("effects of sleep");
  });

  it("leaves the text unchanged when nothing was heard", () => {
    expect(joinDictation("malaria", "   ")).toBe("malaria");
  });
});
