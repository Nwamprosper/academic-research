import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXPORT_COPY } from "@/lib/copy/export";

const mocks = vi.hoisted(() => {
  const db = {
    generation: { findFirst: vi.fn() },
    user: { findUnique: vi.fn() },
    export: { count: vi.fn(), create: vi.fn() },
    paper: { findMany: vi.fn() },
    projectFile: { findFirst: vi.fn(), updateMany: vi.fn() },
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
vi.mock("@/lib/billing/config", async () => {
  const { PLAN_DEFAULTS } = await import("@/lib/billing/defaults");
  return { getPlanConfig: async (plan: string) => PLAN_DEFAULTS[plan as keyof typeof PLAN_DEFAULTS] };
});
vi.mock("@/lib/uploads/blob", () => ({ blobConfigured: () => mocks.blobConfigured.value, writeBlob: mocks.writeBlob }));
vi.mock("../assets", () => ({ printAssets: async () => ({ fontCss: "", sansCss: "", mathCss: "" }) }));
vi.mock("../trace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../trace")>()),
  ensurePublicCode: async () => "K7Q2MZP",
  newWatermarkId: () => "WM12345678",
}));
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
  mocks.db.user.findUnique.mockResolvedValue({ plan: "paid" });
  mocks.db.export.count.mockResolvedValue(0);
  mocks.db.export.create.mockResolvedValue({ id: "e1" });
  mocks.db.paper.findMany.mockResolvedValue([{ id: "p1", authors: [{ name: "Jane Smith" }], year: 2021, title: "T", venue: null, doi: null, landingUrl: null }]);
  mocks.db.$transaction.mockImplementation(async (fn: (tx: typeof mocks.db) => unknown) => fn(mocks.db));
  mocks.db.$executeRaw.mockResolvedValue(1);
  mocks.db.projectFile.findFirst.mockResolvedValue(null);
  mocks.db.projectFile.updateMany.mockResolvedValue({ count: 1 });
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
    expect(result).toEqual({ stored: false, exportId: "e1", file: PDF, contentType: "application/pdf", filename: "Microfinance-Literature-review.pdf" });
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

  it("prints on the Nigerian default layout, or on the project's own document format", async () => {
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[0][2]).toMatchObject({
      size: "A4",
      marginsCm: { top: 2.54, right: 2.54, bottom: 2.54, left: 3.81 },
      restart: true,
      paginate: { frontNumbers: "lower-roman", position: "bottom-center" },
    });
    expect(mocks.renderPdf.mock.calls[0][0]).toContain("--doc-leading: 1.5;");
    mocks.db.generation.findFirst.mockResolvedValue(
      output({
        project: {
          id: "pr1",
          topic: "Microfinance",
          title: "Microfinance",
          citationStyle: "apa",
          projectType: "undergraduate-project",
          formatCache: null,
          briefJson: { citation_style: "apa", document_format: "Letter with 1 inch margins, double spacing, no dedication" },
          briefConfirmedAt: NOW,
        },
      }),
    );
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[1][2]).toMatchObject({ size: "Letter", marginsCm: { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54 } });
    expect(mocks.renderPdf.mock.calls[1][0]).toContain("--doc-leading: 2;");
    expect(mocks.renderPdf.mock.calls[1][0]).not.toContain(">Dedication</h2>");
    // Without the reader (no key in tests) the offline fallback is used and nothing is cached.
    const statements = mocks.db.$executeRaw.mock.calls.map((call) => Array.from(call[0] as TemplateStringsArray).join("?"));
    expect(statements.some((sql) => sql.includes("formatCache"))).toBe(false);
  });

  it("prints on the project's format guide, with the typed document format taking priority", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    mocks.db.projectFile.findFirst.mockResolvedValue({
      id: "f1",
      originalName: "Department guide.docx",
      role: "format_guide",
      status: "ready",
      derivedText: "All projects use Arial 12 on Letter paper with double spacing.",
      derivedTextPath: null,
      formatDiff: null,
    });
    const project = { id: "pr1", topic: "Microfinance", title: "Microfinance", citationStyle: "apa", projectType: "undergraduate-project", formatCache: null, briefConfirmedAt: NOW };
    mocks.db.generation.findFirst.mockResolvedValue(output({ project: { ...project, briefJson: { citation_style: "apa" } } }));
    await createExport("u1", args(), NOW);
    expect(mocks.db.projectFile.findFirst.mock.calls[0][0].where).toMatchObject({ projectId: "pr1", role: "format_guide", status: "ready" });
    expect(mocks.renderPdf.mock.calls[0][2]).toMatchObject({ size: "Letter" });
    expect(mocks.renderPdf.mock.calls[0][0]).toContain("--doc-leading: 2;");
    expect(mocks.renderPdf.mock.calls[0][0]).toContain("Arial");
    // Without the reader the regex reading is cached on the file, marked for a later reading.
    expect(mocks.db.projectFile.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: "f1", role: "format_guide" }, data: { formatDiff: { source: "fallback" } } });

    mocks.db.generation.findFirst.mockResolvedValue(output({ project: { ...project, briefJson: { citation_style: "apa", document_format: "A4 paper" } } }));
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[1][2]).toMatchObject({ size: "A4" });
    expect(mocks.renderPdf.mock.calls[1][0]).toContain("--doc-leading: 2;");
  });

  it("uses a cached reading of the project's format text", async () => {
    const { formatTextHash } = await import("@/lib/templates/instruction");
    const { FORMAT_PROMPT_VERSION } = await import("@/lib/templates/instruction-ai");
    const text = "our department's usual layout";
    mocks.db.generation.findFirst.mockResolvedValue(
      output({
        project: {
          id: "pr1",
          topic: "Microfinance",
          title: "Microfinance",
          citationStyle: "harvard",
          projectType: "undergraduate-project",
          formatCache: { entries: { [formatTextHash(text, FORMAT_PROMPT_VERSION)]: { diff: { formatting: { page: { size: "Letter" } } }, at: NOW.toISOString() } } },
          briefJson: { document_format: text },
          briefConfirmedAt: NOW,
        },
      }),
    );
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[0][2]).toMatchObject({ size: "Letter" });
  });

  it("marks Free plan PDFs with the watermark and leaves paid plans unmarked", async () => {
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[0][2].paginate.watermark).toBeUndefined();
    mocks.db.user.findUnique.mockResolvedValue({ plan: "paid" });
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[1][2].paginate.watermark).toBeUndefined();
    mocks.db.user.findUnique.mockResolvedValue({ plan: "free" });
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[2][2].paginate.watermark).toBe(EXPORT_COPY.watermark);
    expect(EXPORT_COPY.watermark).toBe("Prepared with Academic Research — Free version");
  });

  it("prints the owner's public code and the file's watermark id, and records the id", async () => {
    await createExport("u1", args(), NOW);
    expect(mocks.renderPdf.mock.calls[0][2].paginate.trace).toBe("Ref K7Q2MZP-WM12345678");
    expect(mocks.db.export.create.mock.calls[0][0].data).toMatchObject({ watermarkId: "WM12345678" });
  });

  it("falls back to a direct download when storing fails", async () => {
    mocks.blobConfigured.value = true;
    mocks.writeBlob.mockRejectedValue(new Error("network"));
    await expect(createExport("u1", args(), NOW)).resolves.toMatchObject({ stored: false, file: PDF });
  });

  it("exports Word on request: no browser, a .docx stored for 7 days, charged as export-docx", async () => {
    mocks.blobConfigured.value = true;
    mocks.writeBlob.mockResolvedValue(undefined);
    await expect(createExport("u1", args({ format: "docx" }), NOW)).resolves.toEqual({ stored: true, exportId: "e1" });
    expect(mocks.canExport).toHaveBeenCalledWith("u1", "export-docx");
    expect(mocks.renderPdf).not.toHaveBeenCalled();
    const [path, bytes, type] = mocks.writeBlob.mock.calls[0];
    expect(path).toBe(`exports/u1/pr1/g1-${NOW.getTime()}.docx`);
    expect(type).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(Buffer.from((bytes as Uint8Array).slice(0, 2)).toString()).toBe("PK");
    expect(mocks.db.export.create.mock.calls[0][0].data).toMatchObject({ format: "docx", status: "ready", expiresAt: new Date(NOW.getTime() + EXPORT_TTL_MS) });
    expect(mocks.chargeAction).toHaveBeenCalledWith("u1", "export-docx", { note: "export:e1" });
  });

  it("streams Word with its own name and type without a Blob store", async () => {
    const result = await createExport("u1", args({ format: "docx" }), NOW);
    expect(result).toMatchObject({ stored: false, filename: "Microfinance-Literature-review.docx", contentType: expect.stringContaining("wordprocessingml") });
  });

  it("refuses Word when the plan does not include it, and unknown formats", async () => {
    mocks.canExport.mockImplementation(async (_u: string, action: string) =>
      action === "export-docx" ? { ok: false, reason: "NEED_UPGRADE", message: "Upgrade.", cost: 0 } : { ok: true, cost: 0 },
    );
    const error = await rejection(createExport("u1", args({ format: "docx" }), NOW));
    expect([error.status, error.reason]).toEqual([402, "NEED_UPGRADE"]);
    await expect(createExport("u1", args({ format: "pdf" }), NOW)).resolves.toMatchObject({ exportId: "e1" });
    expect((await rejection(createExport("u1", args({ format: "rtf" }), NOW))).message).toBe(E.badFormat);
  });

  it("builds ASCII-safe download names", () => {
    expect(exportFileName("Ọja: credit & trust / Lagos", "Literature review")).toBe("Oja-credit-trust-Lagos-Literature-review.pdf");
    expect(exportFileName("[Title of the project]", "IT report")).toBe("Title-of-the-project-IT-report.pdf");
  });
});
