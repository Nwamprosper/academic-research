import { describe, expect, it } from "vitest";
import { fileCacheKey, indexFileSections } from "../file-cache";

const section = (over: Record<string, unknown> = {}) => ({
  paperId: "file:f1",
  source: "upload",
  validation: { ok: true },
  workType: "general",
  fileVersion: "2026-10-08T10:00:00.000Z",
  content: "newest",
  ...over,
});

describe("indexFileSections", () => {
  it("keys reusable file sections by file and version, keeping the newest", () => {
    const map = indexFileSections([[section()], [section({ content: "older" })]], "general");
    expect(map.get(fileCacheKey("file:f1", "2026-10-08T10:00:00.000Z"))?.content).toBe("newest");
  });

  it("does not reuse a section once the file has changed", () => {
    const map = indexFileSections([[section()]], "general");
    expect(map.get(fileCacheKey("file:f1", "2026-10-09T08:00:00.000Z"))).toBeUndefined();
  });

  it("skips paper sections, failed checks, other work types and sections without a version", () => {
    const map = indexFileSections(
      [[section({ source: "pdf" }), section({ validation: { ok: false } }), section({ workType: "project" }), section({ fileVersion: undefined })], undefined],
      "general",
    );
    expect(map.size).toBe(0);
  });
});
