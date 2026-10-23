import { describe, expect, it } from "vitest";
import { finishRun } from "../outcome";
import type { StoredValidation } from "../types";

const validation = (ok: boolean): StoredValidation => ({
  ok,
  regenerated: false,
  totalRefs: 0,
  validRefs: 0,
  repairedRefs: 0,
  invalidRefs: 0,
  uncitedSentenceCount: 0,
  sentenceCount: 0,
  uncitedSentences: [],
  freeformCitations: [],
  unknownDois: [],
  papersWithoutText: [],
  lowRelevance: false,
});

describe("finishRun", () => {
  it("completes and charges a verified, complete output", () => {
    expect(finishRun(validation(true), { truncated: false, retractedDropped: 0 })).toMatchObject({ status: "complete", charge: true });
  });

  it("flags and does not charge an output whose citations did not verify", () => {
    expect(finishRun(validation(false), { truncated: false, retractedDropped: 0 })).toMatchObject({ status: "flagged", charge: false });
  });

  it("flags and does not charge an output cut off at the length limit, even when its citations verify", () => {
    const result = finishRun(validation(true), { truncated: true, retractedDropped: 0 });
    expect(result).toMatchObject({ status: "flagged", charge: false });
    expect(result.validation.ok).toBe(false);
    expect(result.validation.warnings?.join(" ")).toMatch(/cut off/);
  });

  it("warns when retracted papers were left out", () => {
    const result = finishRun(validation(true), { truncated: false, retractedDropped: 2 });
    expect(result.status).toBe("complete");
    expect(result.validation.warnings).toEqual(["2 retracted papers were left out of this output."]);
  });
});
