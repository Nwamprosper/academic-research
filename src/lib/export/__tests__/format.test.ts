import { describe, expect, it } from "vitest";
import { chapterLabel, chapterOpener } from "../format";

describe("chapterOpener", () => {
  it("labels the chapter in the template's style and keeps the title", () => {
    expect(chapterOpener("Chapter 1: Introduction")).toEqual({ number: 1, label: "CHAPTER ONE", title: "Introduction" });
    expect(chapterOpener("Chapter 5")).toEqual({ number: 5, label: "CHAPTER FIVE", title: "" });
    expect(chapterOpener("Chapter 3 - Methodology", "CHAPTER 1")).toEqual({ number: 3, label: "CHAPTER 3", title: "Methodology" });
    expect(chapterOpener("Chapter 4: Results", "1")).toEqual({ number: 4, label: "4", title: "Results" });
    expect(chapterOpener("Introduction")).toBeNull();
  });

  it("reads chapter numbers written as words", () => {
    expect(chapterOpener("CHAPTER THREE: Research Methodology")).toEqual({ number: 3, label: "CHAPTER THREE", title: "Research Methodology" });
    expect(chapterOpener("Chapter Two", "CHAPTER 1")?.label).toBe("CHAPTER 2");
    expect(chapterOpener("Chapter Summary: key points")).toBeNull();
  });

  it("falls back to digits beyond twelve", () => {
    expect(chapterLabel(14)).toBe("CHAPTER 14");
  });
});
