import { describe, expect, it } from "vitest";
import { firstName, greetingFor, pickPrompt, promptPool, timeOfDay } from "@/lib/welcome";

describe("firstName", () => {
  it("takes the first word of the display name", () => {
    expect(firstName("  Ada   Lovelace ")).toBe("Ada");
  });

  it("returns null for missing, email-like or overly long names", () => {
    expect(firstName(null)).toBeNull();
    expect(firstName("   ")).toBeNull();
    expect(firstName("ada@example.com")).toBeNull();
    expect(firstName("x".repeat(30))).toBeNull();
  });
});

describe("timeOfDay and greetingFor", () => {
  it("maps local hours to the part of the day", () => {
    expect(timeOfDay(5)).toBe("morning");
    expect(timeOfDay(11)).toBe("morning");
    expect(timeOfDay(12)).toBe("afternoon");
    expect(timeOfDay(16)).toBe("afternoon");
    expect(timeOfDay(17)).toBe("evening");
    expect(timeOfDay(21)).toBe("evening");
    expect(timeOfDay(22)).toBe("night");
    expect(timeOfDay(3)).toBe("night");
  });

  it("greets by name, falling back when there is none", () => {
    expect(greetingFor("Ada", "morning")).toBe("Good morning, Ada");
    expect(greetingFor("Ada", "afternoon")).toBe("Good afternoon, Ada");
    expect(greetingFor("Ada", "evening")).toBe("Good evening, Ada");
    expect(greetingFor("Ada", "night")).toBe("Welcome back, Ada");
    expect(greetingFor(null, "morning")).toBe("Welcome back");
  });
});

describe("prompt selection", () => {
  it("offers a varied pool, with topic lines only when a topic is known", () => {
    const pool = promptPool("morning");
    expect(pool.length).toBeGreaterThanOrEqual(22);
    expect(new Set(pool.map((p) => p.id)).size).toBe(pool.length);
    const withTopic = promptPool("morning", "Malaria vaccine uptake in West Africa and the role of community health workers");
    expect(withTopic.length).toBeGreaterThanOrEqual(24);
    const topicLine = withTopic.find((p) => p.id === "topic0")!;
    expect(topicLine.text).toContain("Malaria vaccine uptake");
    expect(topicLine.text).toContain("…");
  });

  it("never repeats the last prompt", () => {
    const pool = promptPool("evening", "Soil erosion");
    for (const last of pool) {
      for (const r of [0, 0.25, 0.5, 0.75, 0.9999]) {
        expect(pickPrompt(pool, last.id, () => r).id).not.toBe(last.id);
      }
    }
  });

  it("still returns the only prompt when there is no alternative", () => {
    const only = [{ id: "a", text: "A" }];
    expect(pickPrompt(only, "a", () => 0.5)).toEqual(only[0]);
  });
});
