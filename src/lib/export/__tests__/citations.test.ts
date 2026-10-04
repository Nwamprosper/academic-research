import { beforeEach, describe, expect, it, vi } from "vitest";
import { citationFileName, citationRecord, invertName, toBibtex, toRis } from "../citations";

const mocks = vi.hoisted(() => ({
  db: {
    project: { findFirst: vi.fn() },
    generation: { findFirst: vi.fn() },
    paper: { findMany: vi.fn() },
    savedPaper: { findMany: vi.fn() },
  },
  canExport: vi.fn(),
  chargeAction: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/billing/gate", () => ({ canExport: mocks.canExport, chargeAction: mocks.chargeAction }));
vi.mock("../service", () => {
  class ExportError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly reason: string | null = null,
    ) {
      super(message);
    }
  }
  return { ExportError };
});

import { createCitationExport } from "../citation-service";

const SMITH = {
  id: "p1",
  authors: [{ name: "John Kelechi Smith" }, { name: "Ada Okafor" }],
  year: 2021,
  title: "Microfinance & trust in Lagos: 50% of traders",
  venue: "Journal of African Economies",
  doi: "https://doi.org/10.1093/jae/ejab001",
  landingUrl: null,
};
const BELLO = { id: "p2", authors: [{ name: "Musa Bello" }], year: null, title: "Working paper on credit", venue: null, doi: null, landingUrl: "https://example.org/wp" };

describe("citation records", () => {
  it("maps authors, year, title, venue, DOI and URL (DOI links fall back to doi.org)", () => {
    expect(citationRecord(SMITH)).toEqual({
      id: "p1",
      authors: ["John Kelechi Smith", "Ada Okafor"],
      year: 2021,
      title: "Microfinance & trust in Lagos: 50% of traders",
      venue: "Journal of African Economies",
      doi: "10.1093/jae/ejab001",
      url: "https://doi.org/10.1093/jae/ejab001",
    });
    expect(citationRecord(BELLO)).toMatchObject({ doi: null, url: "https://example.org/wp", venue: null });
    expect(invertName("John Kelechi Smith")).toBe("Smith, John Kelechi");
    expect(invertName("Okafor, Ada")).toBe("Okafor, Ada");
    expect(invertName("Plato")).toBe("Plato");
  });

  it("writes BibTeX with escaped characters, unique keys and no page numbers", () => {
    const bib = toBibtex([citationRecord(SMITH), citationRecord(BELLO), citationRecord({ ...SMITH, id: "p3" })]);
    expect(bib).toContain("@article{smith2021microfinance,");
    expect(bib).toContain("@article{smith2021microfinancea,");
    expect(bib).toContain("@misc{bellondworking,");
    expect(bib).toContain("  author = {Smith, John Kelechi and Okafor, Ada}");
    expect(bib).toContain("  title = {{Microfinance \\& trust in Lagos: 50\\% of traders}}");
    expect(bib).toContain("  journal = {Journal of African Economies}");
    expect(bib).toContain("  year = {2021}");
    expect(bib).toContain("  doi = {10.1093/jae/ejab001}");
    expect(bib).toContain("  url = {https://doi.org/10.1093/jae/ejab001}");
    expect(bib).not.toMatch(/pages/i);
  });

  it("writes RIS records with CRLF line endings", () => {
    const ris = toRis([citationRecord(SMITH), citationRecord(BELLO)]);
    const lines = ris.split("\r\n");
    expect(lines.slice(0, 9)).toEqual([
      "TY  - JOUR",
      "AU  - Smith, John Kelechi",
      "AU  - Okafor, Ada",
      "PY  - 2021",
      "TI  - Microfinance & trust in Lagos: 50% of traders",
      "JO  - Journal of African Economies",
      "DO  - 10.1093/jae/ejab001",
      "UR  - https://doi.org/10.1093/jae/ejab001",
      "ER  - ",
    ]);
    expect(ris).toContain("TY  - GEN\r\nAU  - Bello, Musa\r\nTI  - Working paper on credit\r\nUR  - https://example.org/wp\r\nER  - ");
    expect(ris).not.toMatch(/^SP  -|^EP  -/m);
  });

  it("names the file after the project, ASCII only", () => {
    expect(citationFileName("Ọja credit / Lagos", "bib")).toBe("Oja-credit-Lagos-references.bib");
  });
});

describe("createCitationExport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.project.findFirst.mockResolvedValue({ id: "pr1", title: "Microfinance", topic: "Microfinance" });
    mocks.canExport.mockResolvedValue({ ok: true, cost: 0 });
    mocks.db.savedPaper.findMany.mockResolvedValue([{ paper: SMITH }, { paper: BELLO }]);
    mocks.db.paper.findMany.mockResolvedValue([SMITH]);
  });

  it("exports the project's picked papers", async () => {
    const file = await createCitationExport("u1", { projectId: "pr1", format: "ris" });
    expect(file).toMatchObject({ filename: "Microfinance-references.ris", count: 2, contentType: expect.stringContaining("research-info-systems") });
    expect(mocks.canExport).toHaveBeenCalledWith("u1", "export-citations");
    expect(mocks.chargeAction).toHaveBeenCalledWith("u1", "export-citations", { note: "citations:pr1" });
    expect(mocks.db.project.findFirst.mock.calls[0][0].where).toEqual({ id: "pr1", userId: "u1" });
  });

  it("exports an output's cited sources, leaving uploads and uncited papers out", async () => {
    mocks.db.generation.findFirst.mockResolvedValue({
      references: {
        entries: [
          { paperId: "p1", cited: true, basis: "abstract" },
          { paperId: "p2", cited: false, basis: "abstract" },
          { paperId: "file:f1", cited: true, basis: "upload" },
        ],
      },
    });
    const file = await createCitationExport("u1", { projectId: "pr1", format: "bib", outputId: "g1" });
    expect(file.count).toBe(1);
    expect(mocks.db.paper.findMany.mock.calls[0][0].where).toEqual({ id: { in: ["p1"] } });
    expect(file.body).toContain("@article{smith2021microfinance,");
  });

  it("is locked on Student and Free (the gate refuses), and checks format and ownership", async () => {
    mocks.canExport.mockResolvedValue({ ok: false, reason: "NEED_UPGRADE", message: "Available on Pro.", cost: 0 });
    await expect(createCitationExport("u1", { projectId: "pr1", format: "bib" })).rejects.toMatchObject({ status: 402, reason: "NEED_UPGRADE" });
    expect(mocks.db.savedPaper.findMany).not.toHaveBeenCalled();
    await expect(createCitationExport("u1", { projectId: "pr1", format: "csv" })).rejects.toMatchObject({ status: 400 });
    mocks.db.project.findFirst.mockResolvedValue(null);
    await expect(createCitationExport("u2", { projectId: "pr1", format: "bib" })).rejects.toMatchObject({ status: 404 });
  });

  it("says so when there is nothing to export", async () => {
    mocks.db.savedPaper.findMany.mockResolvedValue([]);
    await expect(createCitationExport("u1", { projectId: "pr1", format: "bib" })).rejects.toMatchObject({ status: 404 });
  });
});
