import { describe, expect, it } from "vitest";
import { alreadyMadeBlock, findRepeats, pointsMade, rewriteRepeats } from "../repeats";

const base = [
  "# Heading",
  "Rural schools in the region report shortages of trained teachers across most subjects. [P1:c1 p.2]",
  "Funding for learning materials has fallen steadily since the last national review of education spending.",
  "Rural schools in the region report shortages of trained teachers across most subjects.",
].join("\n\n");

describe("findRepeats", () => {
  it("flags a sentence that appears twice (citations ignored) and lists only the later paragraph", () => {
    const sentence = findRepeats(base).find((h) => h.kind === "sentence");
    expect(sentence?.paragraphs).toEqual([3]);
  });

  it("flags a four-word phrase used more than three times, but not function-word runs", () => {
    const text = Array.from({ length: 5 }, (_, i) => `Paragraph ${i} shows that the gradual erosion of trust matters for outcome ${i}.`).join("\n\n");
    expect(findRepeats(text).some((h) => h.kind === "phrase")).toBe(true);
    const words = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"];
    const plain = words.map((w) => `${w} wording seems to be in the ${w}s view.`).join("\n\n");
    expect(findRepeats(plain).filter((h) => h.text === "to be in the")).toHaveLength(0);
  });

  it("ignores headings, tables and clean text", () => {
    expect(findRepeats("# A\n\n# A\n\n| a | b |\n| a | b |")).toEqual([]);
    expect(findRepeats("One distinct sentence about water quality in the northern basin.\n\nAnother different sentence about soil erosion near the river.")).toEqual([]);
  });
});

describe("rewriteRepeats", () => {
  it("rewrites only the flagged paragraph with one call and keeps the rest", async () => {
    let calls = 0;
    const out = await rewriteRepeats(base, findRepeats(base), async (request) => {
      calls++;
      expect(request).toContain("Rural schools in the region report shortages");
      return "Teacher shortages are widest in remote districts.";
    });
    expect(calls).toBe(1);
    expect(out.split("\n\n")[3]).toBe("Teacher shortages are widest in remote districts.");
    expect(out.split("\n\n")[1]).toContain("[P1:c1 p.2]");
  });

  it("keeps the text when the answer does not match the number of flagged paragraphs", async () => {
    expect(await rewriteRepeats(base, findRepeats(base), async () => "a\n---\nb")).toBe(base);
  });
});

describe("a long document", () => {
  // Thirty paragraphs of distinct wording (every word differs), so any flag would be a false alarm.
  const long = Array.from({ length: 30 }, (_, p) => Array.from({ length: 14 }, (_, w) => `term${p}x${w}`).join(" ") + ".").join("\n\n");

  it("reports nothing for a long document whose paragraphs are all new", () => {
    expect(findRepeats(long)).toEqual([]);
  });

  it("flags a repeated closing sentence and rewrites only that paragraph, in one call", async () => {
    const paragraphs = long.split("\n\n");
    const repeated = "Overall, sustained investment in teacher training remains the most reliable route to better learning outcomes.";
    paragraphs[9] = repeated;
    paragraphs[29] = repeated;
    const text = paragraphs.join("\n\n");
    const hits = findRepeats(text);
    expect(hits.map((h) => h.paragraphs)).toContainEqual([29]);
    let calls = 0;
    const out = await rewriteRepeats(text, hits, async () => {
      calls++;
      return "Training alone cannot close the gap without matching changes in supervision.";
    });
    expect(calls).toBe(1);
    const after = out.split("\n\n");
    expect(after[9]).toBe(repeated);
    expect(after[29]).toContain("supervision");
    expect(after.filter((_, i) => i !== 29)).toEqual(paragraphs.filter((_, i) => i !== 29));
    expect(findRepeats(out)).toEqual([]);
  });
});

describe("points already made", () => {
  it("gives one short line per paragraph", () => {
    const points = pointsMade(base);
    expect(points).toHaveLength(3);
    expect(alreadyMadeBlock(points)).toContain("<points_already_made>");
    expect(alreadyMadeBlock([])).toBe("");
  });
});
