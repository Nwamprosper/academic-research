import { describe, expect, it } from "vitest";
import { authorsFromLine, citeComplete, displayTitle, findCiteMeta, frontPageCite, parseCiteMeta } from "../cite-meta";

const FRONT = `Journal of Rural Education
Published: 12 March 2021
Teacher Shortages in Rural Nigerian Secondary Schools
Ngozi Okafor, Ibrahim Musa and Ada Eze
Department of Education, University of Nsukka
Abstract
https://doi.org/10.1234/jre.2021.045`;

describe("front page", () => {
  it("reads title, authors, year and DOI the page states", () => {
    const c = frontPageCite(FRONT);
    expect(c.title).toBe("Teacher Shortages in Rural Nigerian Secondary Schools");
    expect(c.authors).toEqual(["Ngozi Okafor", "Ibrahim Musa", "Ada Eze"]);
    expect(c.year).toBe(2021);
    expect(c.doi).toBe("10.1234/jre.2021.045");
  });

  it("leaves everything empty when the page states nothing usable", () => {
    expect(frontPageCite("1\n\nsome body text here that is not a title page at all")).toEqual({});
  });

  it("does not take affiliations or sentences as author lines", () => {
    expect(authorsFromLine("Department of Education, University of Nsukka")).toBeNull();
    expect(authorsFromLine("This study examines the shortage of teachers")).toBeNull();
  });
});

describe("findCiteMeta", () => {
  const crossref = async () =>
    new Response(
      JSON.stringify({
        message: {
          title: ["Teacher Shortages in Rural Nigerian Secondary Schools"],
          author: [
            { given: "Ngozi", family: "Okafor" },
            { given: "Ibrahim", family: "Musa" },
          ],
          issued: { "date-parts": [[2021]] },
          "container-title": ["Journal of Rural Education"],
          volume: "12",
        },
      }),
    );

  it("uses the registry record for the DOI on the front page", async () => {
    const c = await findCiteMeta({ firstPage: FRONT }, crossref);
    expect(c.origin).toBe("registry");
    expect(c.authors).toEqual(["Okafor, Ngozi", "Musa, Ibrahim"]);
    expect(c.source).toBe("Journal of Rural Education");
    expect(citeComplete(c)).toBe(true);
  });

  it("ignores a registry record for a different work", async () => {
    const other = async () => new Response(JSON.stringify({ message: { title: ["Quantum Dots in Photovoltaics"], author: [{ family: "Lee", given: "K" }], issued: { "date-parts": [[2019]] } } }));
    const c = await findCiteMeta({ firstPage: FRONT }, other);
    expect(c.authors).toEqual(["Ngozi Okafor", "Ibrahim Musa", "Ada Eze"]);
    expect(c.year).toBe(2021);
  });

  it("invents nothing when there is no DOI and no details", async () => {
    const c = await findCiteMeta({ firstPage: "1\n\nplain text without a title page" }, async () => {
      throw new Error("no network call expected");
    });
    expect(citeComplete(c)).toBe(false);
    expect(c.authors).toEqual([]);
    expect(c.year).toBeNull();
  });

  it("falls back to OpenAlex when Crossref fails", async () => {
    const f = async (url: string) =>
      url.includes("crossref")
        ? new Response("", { status: 404 })
        : new Response(JSON.stringify({ title: "Teacher Shortages in Rural Nigerian Secondary Schools", publication_year: 2021, authorships: [{ author: { display_name: "Ngozi Okafor" } }], primary_location: { source: { display_name: "Journal of Rural Education" } } }));
    const c = await findCiteMeta({ firstPage: FRONT }, f);
    expect(c.origin).toBe("registry");
    expect(c.authors).toEqual(["Ngozi Okafor"]);
  });
});

describe("helpers", () => {
  it("never shows a generic name: the title is the file name without its extension", () => {
    expect(displayTitle("Rural_schools_report.pdf", null)).toBe("Rural schools report");
    expect(displayTitle("x.pdf", parseCiteMeta({ title: "My title" }))).toBe("My title");
  });
  it("parseCiteMeta rejects an impossible year", () => {
    expect(parseCiteMeta({ year: 3021, authors: ["A B"] })?.year).toBeNull();
  });
});
