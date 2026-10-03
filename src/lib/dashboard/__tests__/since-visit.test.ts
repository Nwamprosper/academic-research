import { describe, expect, it } from "vitest";
import {
  buildSinceVisitParams,
  isoDay,
  pickSinceVisitTopics,
  sanitiseFilterText,
  SINCE_VISIT_MAX_DAYS,
  sinceVisitFrom,
} from "../since-visit";

const now = new Date("2026-10-03T18:00:00Z");

describe("sinceVisitFrom", () => {
  it("uses the previous visit when it is recent", () => {
    const last = new Date("2026-09-28T10:00:00Z");
    expect(sinceVisitFrom(last, now)).toEqual({ from: last, capped: false });
  });

  it("caps a very old visit at 60 days and says so", () => {
    const result = sinceVisitFrom(new Date("2026-01-01T00:00:00Z"), now);
    expect(result.capped).toBe(true);
    expect(isoDay(result.from)).toBe(isoDay(new Date(now.getTime() - SINCE_VISIT_MAX_DAYS * 86_400_000)));
  });
});

describe("buildSinceVisitParams", () => {
  it("builds a title-and-abstract query from the previous visit to today, newest first", () => {
    const params = buildSinceVisitParams("Malaria vaccine uptake", new Date("2026-09-28T10:00:00Z"), now, { perPage: 3 });
    expect(params.get("filter")).toBe(
      "title_and_abstract.search:Malaria vaccine uptake,from_publication_date:2026-09-28,to_publication_date:2026-10-03,is_paratext:false,is_retracted:false",
    );
    expect(params.get("sort")).toBe("publication_date:desc");
    expect(params.get("per_page")).toBe("3");
    expect(params.get("select")).toContain("open_access");
    expect(params.has("mailto")).toBe(false);
  });

  it("strips characters that would break the OpenAlex filter syntax", () => {
    const params = buildSinceVisitParams("Cassava, yam | maize: yields!", now, now);
    expect(params.get("filter")).toMatch(/^title_and_abstract\.search:Cassava yam maize yields,from_publication_date:/);
    expect(sanitiseFilterText('  "a,b"  ')).toBe("a b");
  });

  it("adds mailto and api_key when given", () => {
    const params = buildSinceVisitParams("Topic", now, now, { mailto: "team@example.org", apiKey: "k" });
    expect(params.get("mailto")).toBe("team@example.org");
    expect(params.get("api_key")).toBe("k");
  });
});

describe("pickSinceVisitTopics", () => {
  it("takes the 3 most recent distinct topics", () => {
    const projects = [
      { id: "1", topic: "Malaria vaccine uptake", topicKey: "malaria vaccine uptake" },
      { id: "2", topic: "Malaria vaccine uptake", topicKey: "malaria vaccine uptake" },
      { id: "3", topic: "Cassava", topicKey: "cassava" },
      { id: "4", topic: "x", topicKey: "x" },
      { id: "5", topic: "Solar drying", topicKey: "solar drying" },
      { id: "6", topic: "Climate finance", topicKey: "climate finance" },
    ];
    expect(pickSinceVisitTopics(projects).map((p) => p.id)).toEqual(["1", "3", "5"]);
  });
});
