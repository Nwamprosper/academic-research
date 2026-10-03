import { describe, expect, it } from "vitest";
import { joinDictation, sessionTranscript } from "../use-dictation";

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

describe("sessionTranscript", () => {
  it("joins finished phrases and keeps the phrase in progress apart", () => {
    expect(
      sessionTranscript([
        { isFinal: true, transcript: "I worked in the" },
        { isFinal: true, transcript: " maintenance unit" },
        { isFinal: false, transcript: " for six" },
      ]),
    ).toEqual({ final: "I worked in the maintenance unit", interim: "for six" });
  });

  it("does not repeat words when each final result repeats the phrase so far", () => {
    expect(
      sessionTranscript([
        { isFinal: true, transcript: "I worked" },
        { isFinal: true, transcript: "I worked in the" },
        { isFinal: true, transcript: "I worked in the maintenance unit" },
      ]),
    ).toEqual({ final: "I worked in the maintenance unit", interim: "" });
  });

  it("ignores empty results", () => {
    expect(sessionTranscript([{ isFinal: false, transcript: "  " }])).toEqual({ final: "", interim: "" });
  });
});
