import { describe, expect, it } from "vitest";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { isLegacyWord, kindFromName } from "../kinds";

describe("older Word files", () => {
  it("recognises .doc, and only .doc", () => {
    expect(isLegacyWord("Thesis.DOC")).toBe(true);
    expect(isLegacyWord("thesis.docx")).toBe(false);
    expect(isLegacyWord("notes.txt")).toBe(false);
  });

  it("is not an accepted upload kind, so it can never reach extraction", () => {
    expect(kindFromName("thesis.doc", "application/msword")).toBeNull();
    expect(kindFromName("thesis.doc", "")).toBeNull();
    expect(kindFromName("thesis.docx", "")).toBe("docx");
  });

  it("tells the student the one step that fixes it", () => {
    expect(UPLOADS_COPY.legacyWord).toContain(".docx");
    expect(UPLOADS_COPY.legacyWord).toContain("Save As");
  });
});
