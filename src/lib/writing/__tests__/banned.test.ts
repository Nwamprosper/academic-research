import { describe, expect, it } from "vitest";
import { flaggedNote, scanBanned } from "../banned";

const ids = (text: string) => scanBanned(text).map((h) => h.id);

describe("scanBanned", () => {
  it("catches text that reveals how the paper was produced", () => {
    expect(ids("The sources provided do not define the term.")).not.toEqual([]);
    expect(ids("The supplied sources do not define the term.")).toContain("provided-sources");
    expect(ids("Several studies were supplied for this review.")).toContain("supplied-sources");
    expect(ids("Only a few papers are available to this review.")).toContain("available-to");
    expect(ids("Smith (2020) was read only through its abstract.")).toContain("abstract-only");
    expect(ids("As an AI, I cannot verify this.")).toContain("as-an-ai");
    expect(ids("Based on the information provided, the trial was small.")).toContain("based-on-info");
    expect(ids("In this response I summarise the field.")).toContain("this-response");
    expect(ids("The introduction states [Topic] clearly.")).toContain("placeholder-field");
  });

  it("catches stock phrases", () => {
    expect(ids("It is important to note that rainfall varied.")).toContain("important-to-note");
    expect(ids("Water plays a crucial role in growth.")).toContain("crucial-role");
    expect(ids("In today's world, schools differ.")).toContain("todays-world");
    expect(ids("We delve into the evidence.")).toContain("delve");
    expect(ids("Taken together, the studies agree.")).toContain("taken-together");
  });

  it("passes ordinary academic text, including words the list shares with real topics", () => {
    const fine = [
      "The regression model predicts attendance with an R-squared of 0.61.",
      "Each user interface was tested with twelve pupils.",
      "Reagents supplied by the manufacturer were stored at 4 degrees.",
      "The abstract of the thesis is read before the viva.",
      "Questionnaires were provided to all teachers in the sample.",
      "The literature describes three classes of intervention.",
    ];
    for (const sentence of fine) expect(ids(sentence), sentence).toEqual([]);
  });

  it("ignores headings, tables and cite markers", () => {
    const text = "## It is important to note\n\n| delve | taken together |\n\nGains were large [P1:c2 p.3].";
    expect(scanBanned(text)).toEqual([]);
  });

  it("returns the sentence for the regeneration note", () => {
    const hits = scanBanned("Gains were large. It is important to note that gains faded.");
    expect(hits).toHaveLength(1);
    expect(flaggedNote(hits)).toContain("- It is important to note that gains faded.");
  });
});
