import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../../..");
const SKIP = new Set(["generated", "node_modules", "__tests__"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx|md)$/.test(name) ? [path] : [];
  });
}

/** Accuracy promises no tool can keep. Lines that forbid the wording (admin hints, caption rules) are allowed. */
const PROMISE =
  /100\s?%\s*(accura|correct|reliab|error)|guarantee[ds]?\s+(accura|correct|result|citation|source)|accuracy guarantee|error[- ]free|zero errors|never wrong|always (accurate|correct)|perfectly accurate/i;
const PROHIBITION = /\b(never|must not|do not|don't|refus|forbid|no )/i;

describe("accuracy wording", () => {
  it('has no "100% accuracy" or similar promise in the app source', () => {
    const hits = files(ROOT).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, i) => ({ file: file.replace(ROOT, "src"), line: i + 1, text: line.trim() }))
        .filter((l) => PROMISE.test(l.text) && !PROHIBITION.test(l.text)),
    );
    expect(hits).toEqual([]);
  });

  it("the quality copy promises checks, not correctness", async () => {
    const { QUALITY_COPY } = await import("@/lib/copy/quality");
    const all = JSON.stringify([QUALITY_COPY.panel, QUALITY_COPY.tier, QUALITY_COPY.report]);
    expect(PROMISE.test(all)).toBe(false);
    expect(QUALITY_COPY.panel.reminder).toMatch(/can make mistakes/i);
  });
});
