import { describe, expect, it } from "vitest";
import { shortTopicLabel, topicsFromGroups, TRENDING_COUNTRIES } from "../trending";

describe("topicsFromGroups", () => {
  it("skips unknown groups, de-duplicates labels and respects the limit", () => {
    const topics = topicsFromGroups(
      {
        group_by: [
          { key: "unknown", key_display_name: "unknown", count: 900 },
          { key: "https://openalex.org/T1", key_display_name: "Malaria Research and Control", count: 120 },
          { key: "https://openalex.org/T2", key_display_name: "Malaria Research and Control", count: 80 },
          { key: "https://openalex.org/T3", key_display_name: "Climate Change and Agriculture", count: 70 },
          { key: "https://openalex.org/T4", key_display_name: null, count: 60 },
          { key: "https://openalex.org/T5", key_display_name: "Soil Health", count: 50 },
        ],
      },
      2,
    );
    expect(topics).toEqual([
      { label: "Malaria Research and Control", query: "Malaria Research and Control", works: 120 },
      { label: "Climate Change and Agriculture", query: "Climate Change and Agriculture", works: 70 },
    ]);
  });

  it("returns [] for an empty response", () => {
    expect(topicsFromGroups({}, 5)).toEqual([]);
  });

  it("keeps the full name as the query when the label is shortened", () => {
    const name = "Advanced Machine Learning Techniques for Medical Image Analysis and Diagnosis";
    const [topic] = topicsFromGroups({ group_by: [{ key: "T", key_display_name: name, count: 3 }] }, 5);
    expect(topic.query).toBe(name);
    expect(topic.label).toBe(shortTopicLabel(name));
    expect(topic.label.length).toBeLessThanOrEqual(39);
  });
});

describe("shortTopicLabel", () => {
  it("does not leave trailing punctuation on a shortened label", () => {
    expect(shortTopicLabel("Linguistic, Cultural, and Literary Studies")).toBe("Linguistic, Cultural");
    expect(shortTopicLabel("Race, Identity, and Education in Brazil")).toBe("Race, Identity");
  });
});

describe("TRENDING_COUNTRIES", () => {
  it("lists unique ISO alpha-2 codes", () => {
    expect(new Set(TRENDING_COUNTRIES).size).toBe(TRENDING_COUNTRIES.length);
    for (const code of TRENDING_COUNTRIES) expect(code).toMatch(/^[A-Z]{2}$/);
  });
});
