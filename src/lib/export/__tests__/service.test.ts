import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXPORT_COPY } from "@/lib/copy/export";

const mocks = vi.hoisted(() => {
  const db = {
    generation: { findFirst: vi.fn() },
    export: { count: vi.fn(), create: vi.fn() },
    paper: { findMany: vi.fn() },
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
  };
  return {
    db,
    canExport: vi.fn(),
    chargeAction: vi.fn(),
    renderPdf: vi.fn(),
    writeBlob: vi.fn(),
    blobConfigured: { value: false },
  };
});

vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/billing/gate", () => ({ canExport: mocks.canExport, chargeAction: mocks.chargeAction }));
vi.mock("@/lib/uploads/blob", () => ({ blobConfigured: () => mocks.blobConfigured.value, writeBlob: mocks.writeBlob }));
vi.mock("../assets", () => ({ printAssets: async () => ({ fontCss: "", sansCss: "", mathCss: "" }) }));
vi.mock("../pdf", async () => {
  class BrowserUnavailableError extends Error {}
  return { BrowserUnavailableError, renderPdf: mocks.renderPdf };
});

import { BrowserUnavailableError } from "../pdf";
import { createExport, EXPORT_RATE_LIMIT, EXPORT_TTL_MS, ExportError, exportPath } from "../service";
import { exportFileName } from "../queries";

const E = EXPORT_COPY.errors;
const NOW = new Date("2026-10-03T12:00:00Z");
const PDF = new TextEncoder().encode("%PDF-1.7 test");

const output = (over: Record<string, unknown> = {}) => ({
  id: "g1",
  task: "lit-review",
  status: "complete",
  content: "## Introduction\n\nText [[cite:p1@2]].",
  question: null,
  references: {
    entries: [{ paperId: "p1", inText: "Smith, 2021", text: "Smith, J. (2021) T.", title: "T", doi: null, url: null, basis: "abstract", cited: true }],
  },
  project: { topic: "Microfinance", title: "Microfinance", citationStyle: "apa", briefJson: { citation_style: "apa" }, briefConfirmedAt: NOW },
  ...over,
});

async function rejection(promise: Promise<unknown>): Promise<ExportError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ExportError);
  return error as ExportError;
}

const args = (over: Record<string, unknown> = {}) => ({ projectId: "pr1", outputId: "g1", ...over });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.blobConfigured.value = false;
  mocks.db.generation.findFirst.mockResolvedValue(output());
  mocks.db.export.count.mockResolvedValue(0);
  mocks.db.export.create.mockResolvedValue({ id: "e1" });
  mocks.db.paper.findMany.mockResolvedValue([{ id: "p1", authors: [{ name: "Jane Smith" }], year: 2021, title: "T", venue: null, doi: null, landingUrl: null }]);
  mocks.db.$transaction.mockImplementation(async (fn: (tx: typeof mocks.db) => unknown) => fn(mocks.db));
  mocks.db.$executeRaw.mockResolvedValue(1);
  mocks.canExport.mockResolvedValue({ ok: true, cost: 0 });
  mocks.renderPdf.mockResolvedValue(PDF);
});

describe("createExport gating", () => {
  it("only finds the caller's own visible outputs", async () => {
    mocks.db.generation.findFirst.mockResolvedValue(null);
    const error = await rejection(createExport("u1", args(), NOW));
    expect([error.status, error.message]).toEqual([404, E.notFound]);
    expect(mocks.db.generation.findFirst.mock.calls[0][0].where).toMatchObject({ id: "g1", projectId: "pr1", userId: "u1" });
    expect(mocks.renderPdf).not.toHaveBeenCalled();
  });

  it("refuses unfinished documents", async () => {
    mocks.db.generation.findFirst.mockResolvedValue(output({ status: "streaming" }));
    expect((await rejection(createExport("u1", args(), NOW))).status).toBe(409);
    mocks.db.generation.findFirst.mockResolvedValue(output({ status: "flagged" }));
    await expect(createExport("u1", args(), NOW)).resolves.toMatchObject({ exportId: "e1" });
  });

  it("returns EXPORT_LOCKED on Free and NEED_UPGRADE when the plan has lapsed (402), without rendering", async () => {
    mocks.canExport.mockResolvedValue({ ok: false, reason: "EXPORT_LOCKED", message: "Upgrade to unlock export.", cost: 0 });
    let error = await rejection(createExport("u1", args(), NOW));
    expect([error.status, error.reason]).toEqual([402, "EXPORT_LOCKED"]);
    mocks.canExport.mockResolvedValue({ ok: false, reason: "NEED_UPGRADE", message: "Renew.", cost: 0 });
    error = await rejection(createExport("u1", args(), NOW));
    expect([error.status, error.reason]).toEqual([402, "NEED_UPGRADE"]);
    mocks.canExport.mockResolvedValue({ ok: false, reason: "EMAIL_UNVERIFIED", message: "Verify.", cost: 0 });
    expect((await rejection(createExport("u1", args(), NOW))).reason).toBe("EMAIL_UNVERIFIED");
    expect(mocks.renderPdf).not.toHaveBeenCalled();
    expect(mocks.db.export.create).not.toHaveBeenCalled();
  });

  it("rate-limits exports per user per minute", async () => {
    mocks.db.export.count.mockResolvedValue(EXPORT_RATE_LIMIT);
    const error = await rejection(createExport("u1", args(), NOW));
    expect([error.status, error.message]).toEqual([429, E.tooMany]);
    expect(mocks.db.export.count).toHaveBeenCalledWith({ where: { userId: "u1", createdAt: { gt: new Date(NOW.getTime() - 60_000) } } });
  });

  it("rejects an unknown citation style", async () => {
    expect((await rejection(createExport("u1", args({ style: "mla" }), NOW))).status).toBe(400);
  });

  it("gives the neutral unavailable message when no browser exists", async () => {
    mocks.renderPdf.mockRejectedValue(new BrowserUnavailableError());
    const error = await rejection(createExport("u1", args(), NOW));
    expect([error.status, error.message]).toEqual([503, "Export is unavailable right now. Please try again later."]);
    mocks.renderPdf.mockRejectedValue(new Error("crash"));
    expect((await rejection(createExport("u1", args(), NOW))).message).toBe(E.failed);
  });
});

describe("createExport output", () => {
  it("streams the PDF directly without a Blob store and records a streamed row", async () => {
    const result = await createExport("u1", args({ style: "harvard" }), NOW);
    expect(result).toEqual({ stored: false, exportId: "e1", pdf: PDF, filename: "Microfinance-Literature-review.pdf" });
    expect(mocks.db.export.create.mock.calls[0][0].data).toMatchObject({
      userId: "u1",
      projectId: "pr1",
      generationId: "g1",
      citationStyle: "harvard",
      blobPath: null,
      status: "streamed",
      bytes: PDF.byteLength,
      expiresAt: new Date(NOW.getTime() + EXPORT_TTL_MS),
    });
    expect(mocks.db.$executeRaw).not.toHaveBeenCalled();
    expect(mocks.chargeAction).toHaveBeenCalledWith("u1", "export-pdf", { note: "export:e1" });
  });

  it("stores privately for 7 days, counts the bytes toward storage, and defaults to the project's style (APA)", async () => {
    mocks.blobConfigured.value = true;
    const result = await createExport("u1", args(), NOW);
    expect(result).toEqual({ stored: true, exportId: "e1" });
    const path = exportPath("u1", "pr1", "g1", NOW);
    expect(path).toBe(`exports/u1/pr1/g1-${NOW.getTime()}.pdf`);
    expect(mocks.writeBlob).toHaveBeenCalledWith(path, PDF, "application/pdf");
    expect(mocks.db.export.create.mock.calls[0][0].data).toMatchObject({ blobPath: path, status: "ready", citationStyle: "apa" });
    expect(mocks.db.$executeRaw.mock.calls[0][1]).toBe(BigInt(PDF.byteLength));
    expect(mocks.renderPdf.mock.calls[0][0]).toContain("Smith, J. (2021). T.");
  });

  it("uses Harvard when the project is set to Harvard and no style is chosen", async () => {
    mocks.db.generation.findFirst.mockResolvedValue(
      output({ project: { topic: "Microfinance", title: "Microfinance", citationStyle: "harvard", briefJson: null, briefConfirmedAt: null } }),
    );
    await createExport("u1", args(), NOW);
    expect(mocks.db.export.create.mock.calls[0][0].data).toMatchObject({ citationStyle: "harvard" });
    expect(mocks.renderPdf.mock.calls[0][0]).toContain("Smith, J. (2021) T.");
  });

  it("prints on the standard US Letter layout, or on the project's own document format", async () => {
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[0][2]).toMatchObject({ page: "Letter", margins: { top: 1, right: 1, bottom: 1, left: 1.25 } });
    mocks.db.generation.findFirst.mockResolvedValue(
      output({
        project: {
          topic: "Microfinance",
          title: "Microfinance",
          citationStyle: "apa",
          briefJson: { citation_style: "apa", document_format: "A4 with 1 inch margins, 1.5 spacing" },
          briefConfirmedAt: NOW,
        },
      }),
    );
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[1][2]).toMatchObject({ page: "A4", margins: { top: 1, right: 1, bottom: 1, left: 1 }, lineHeight: 1.5 });
  });

  it("falls back to a direct download when storing fails", async () => {
    mocks.blobConfigured.value = true;
    mocks.writeBlob.mockRejectedValue(new Error("network"));
    await expect(createExport("u1", args(), NOW)).resolves.toMatchObject({ stored: false, pdf: PDF });
  });

  it("builds ASCII-safe download names", () => {
    expect(exportFileName("Ọja: credit & trust / Lagos", "Literature review")).toBe("Oja-credit-trust-Lagos-Literature-review.pdf");
    expect(exportFileName("[Title of the project]", "IT report")).toBe("Title-of-the-project-IT-report.pdf");
  });
});
