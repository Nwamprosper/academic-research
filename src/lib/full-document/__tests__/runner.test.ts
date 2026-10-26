import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveLayout } from "@/lib/templates/layout";

/* ---------------------------------------------------------------- in-memory database */

type Row = Record<string, unknown> & { id: string };
const tables: Record<string, Row[]> = {};
let seq = 0;
const now = () => new Date(Date.now());

function cond(value: unknown, test: unknown): boolean {
  if (test && typeof test === "object" && !Array.isArray(test) && !(test instanceof Date)) {
    const t = test as Record<string, unknown>;
    if ("in" in t) return (t.in as unknown[]).includes(value);
    if ("notIn" in t) return !(t.notIn as unknown[]).includes(value);
    if ("lt" in t) return value instanceof Date && value < (t.lt as Date);
    if ("has" in t) return Array.isArray(value) && value.includes(t.has);
  }
  return value === test;
}

function matches(table: string, row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, test]) => {
    if (test === undefined) return true;
    if (key === "document") {
      const doc = tables.fullDocument.find((d) => d.id === row.documentId)!;
      return matches("fullDocument", doc, test as Record<string, unknown>);
    }
    if (key === "segments" && table === "fullDocument") {
      const none = (test as { none: Record<string, unknown> }).none;
      return !tables.documentSegment.some((s) => s.documentId === row.id && matches("documentSegment", s, none));
    }
    return cond(row[key], test);
  });
}

function apply(row: Row, data: Record<string, unknown>) {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === "object" && "increment" in (value as object)) row[key] = (row[key] as number) + (value as { increment: number }).increment;
    else row[key] = value;
  }
  row.updatedAt = now();
}

const DEFAULTS: Record<string, Record<string, unknown>> = {
  fullDocument: { status: "setup", coinsReserved: 0, coinsCharged: 0, error: null, outputId: null, completedAt: null, handoffs: 0 },
  documentSegment: { status: "queued", uploadFileIds: [], content: null, rawContent: null, references: null, memory: null, checks: null, coins: 0, attempts: 0, error: null, generationId: null },
  generation: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costEstimateUsd: null },
};

function create(table: string, data: Record<string, unknown>): Row {
  const row: Row = { ...DEFAULTS[table], ...data, id: `${table}-${++seq}`, createdAt: now(), updatedAt: now() };
  if (table === "fullDocument" && data.segments) {
    delete row.segments;
    for (const s of (data.segments as { create: Record<string, unknown>[] }).create) create("documentSegment", { ...s, documentId: row.id });
  }
  (tables[table] ??= []).push(row);
  return row;
}

function withInclude(table: string, row: Row | undefined, include?: Record<string, unknown>) {
  if (!row) return null;
  const out: Record<string, unknown> = { ...row };
  if (table === "fullDocument" && include?.segments) {
    const where = (include.segments as { where?: Record<string, unknown> }).where;
    out.segments = tables.documentSegment
      .filter((s) => s.documentId === row.id && matches("documentSegment", s, where))
      .sort((a, b) => (a.order as number) - (b.order as number))
      .map((s) => ({ ...s }));
  }
  if (table === "fullDocument" && include?.project) out.project = tables.project.find((p) => p.id === row.projectId);
  return out;
}

function model(table: string) {
  const rows = () => (tables[table] ??= []);
  return {
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => create(table, data)),
    findUnique: vi.fn(async ({ where, include, select }: { where: Record<string, unknown>; include?: Record<string, unknown>; select?: Record<string, unknown> }) =>
      withInclude(table, rows().find((r) => matches(table, r, where)), include ?? select),
    ),
    findUniqueOrThrow: vi.fn(async ({ where, select }: { where: Record<string, unknown>; select?: Record<string, unknown> }) => {
      const found = withInclude(table, rows().find((r) => matches(table, r, where)), select);
      if (!found) throw new Error("not found");
      return found;
    }),
    findFirst: vi.fn(async ({ where, include, select }: { where: Record<string, unknown>; include?: Record<string, unknown>; select?: Record<string, unknown> }) =>
      withInclude(table, rows().find((r) => matches(table, r, where)), include ?? select),
    ),
    findMany: vi.fn(async ({ where, take }: { where?: Record<string, unknown>; take?: number } = {}) => rows().filter((r) => matches(table, r, where)).slice(0, take ?? 1000)),
    update: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const row = rows().find((r) => matches(table, r, where));
      if (!row) throw new Error(`no ${table}`);
      apply(row, data);
      return row;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const hit = rows().filter((r) => matches(table, r, where));
      hit.forEach((r) => apply(r, data));
      return { count: hit.length };
    }),
    createMany: vi.fn(async ({ data }: { data: Record<string, unknown>[] }) => {
      data.forEach((d) => create(table, d));
      return { count: data.length };
    }),
    delete: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
      tables[table] = rows().filter((r) => !matches(table, r, where));
    }),
    count: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) => rows().filter((r) => matches(table, r, where)).length),
  };
}

const fakeDb = {
  fullDocument: model("fullDocument"),
  documentSegment: model("documentSegment"),
  generation: model("generation"),
  usageEvent: model("usageEvent"),
  projectFile: model("projectFile"),
  project: model("project"),
  paper: model("paper"),
  $transaction: vi.fn(async (arg: unknown) => (typeof arg === "function" ? (arg as (tx: unknown) => unknown)(fakeDb) : Promise.all(arg as Promise<unknown>[]))),
};

/* ---------------------------------------------------------------- mocks */

const writers = vi.hoisted(() => ({
  writePrelims: vi.fn(),
  writeChapter: vi.fn(),
  fitUpload: vi.fn(),
  writeAbstract: vi.fn(),
  runConsistency: vi.fn(),
  extractMemory: vi.fn(),
}));
const billing = vi.hoisted(() => ({
  canStartFullDocument: vi.fn(),
  chargeSegment: vi.fn(),
  reholdFullDocument: vi.fn(),
  releaseFullDocument: vi.fn(),
  reserveFullDocument: vi.fn(),
}));
const schedule = vi.hoisted(() => ({ requestAdvance: vi.fn() }));
const store = vi.hoisted(() => ({ loadSelectedPapers: vi.fn() }));

vi.mock("@/lib/db", () => ({ db: fakeDb }));
vi.mock("../writers", () => ({ ...writers, usageCostUsd: () => 0.01 }));
vi.mock("../schedule", () => schedule);
vi.mock("@/lib/generation/store", () => store);
vi.mock("@/lib/billing/full-document", async () => {
  const pricing = await vi.importActual<typeof import("@/lib/billing/full-document-pricing")>("@/lib/billing/full-document-pricing");
  return { ...billing, fullDocumentActionFor: pricing.fullDocumentActionFor };
});
vi.mock("@/lib/generation/config", async () => {
  const actual = await vi.importActual<typeof import("@/lib/generation/config")>("@/lib/generation/config");
  return { ...actual, missingConfig: () => null };
});
/** The engine's waiting-for-upload path is exercised with a template whose Methodology and Results uploads are required. */
let requireUploads = true;
vi.mock("@/lib/templates/project-layout", () => ({
  resolveProjectLayout: async (input: { kind: "full-document"; project: { projectType: string | null } }) => {
    const layout = resolveLayout({ kind: input.kind, workType: input.project.projectType });
    if (!requireUploads) return { layout, guide: null };
    const body = layout.template.structure.body.map((c) =>
      c.upload_request && c.content_source === "user_upload_or_ai" && ["ch3", "ch4"].includes(c.id)
        ? { ...c, content_source: "user_upload" as const, upload_request: { ...c.upload_request, blocking: true, allow_skip: false } }
        : c,
    );
    return { layout: { ...layout, template: { ...layout.template, structure: { ...layout.template.structure, body } } }, guide: null };
  },
}));

const runner = await import("../runner");
const { GenerationInputError } = await import("@/lib/generation/config");

/* ---------------------------------------------------------------- helpers */

const USER = "user-1";
const BRIEF = { title_or_topic: "Microfinance in Lagos", institution: "Uni", department: "Economics" };
const SETUP = { studyType: "quantitative" as const, supervisor: "", researchQuestions: [], hypotheses: [], instructions: "" };

function seedProject(projectType: string) {
  tables.project = [
    { id: "proj-1", userId: USER, topic: "Microfinance", title: "Microfinance in Lagos", projectType, formatCache: null, briefJson: BRIEF, briefConfirmedAt: new Date(), citationStyle: "apa" },
  ];
}

function output(text: string) {
  return { content: text, rawContent: text, references: [{ paperId: "p1", inText: "Ade (2020)", text: "Ade (2020)", title: "T", doi: null, url: null, basis: "full_text", cited: true }], model: "m" };
}

async function start(projectType = "undergraduate-project") {
  seedProject(projectType);
  const result = await runner.startFullDocument(USER, "proj-1", SETUP);
  if (!result.ok) throw new Error(result.message);
  return result.documentId;
}

const segments = (documentId: string) =>
  tables.documentSegment.filter((s) => s.documentId === documentId).sort((a, b) => (a.order as number) - (b.order as number));
const seg = (documentId: string, key: string) => segments(documentId).find((s) => s.key === key)!;
const doc = (documentId: string) => tables.fullDocument.find((d) => d.id === documentId)!;

async function runUntilStop(documentId: string, max = 30) {
  for (let i = 0; i < max; i++) if (!(await runner.advanceOnce(documentId)).continue) return;
}

beforeEach(() => {
  for (const key of Object.keys(tables)) delete tables[key];
  tables.projectFile = [];
  tables.documentSegment = [];
  tables.fullDocument = [];
  tables.generation = [];
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  billing.canStartFullDocument.mockResolvedValue({ ok: true, action: "full-project", price: 1000, fullPrice: 1000, preview: false, reason: null, wallet: {} });
  billing.reserveFullDocument.mockResolvedValue({ price: 1000, wallet: {} });
  billing.chargeSegment.mockImplementation(async (_u: string, documentId: string, segmentId: string, coins: number) => {
    const s = tables.documentSegment.find((r) => r.id === segmentId)!;
    if ((s.coins as number) > 0) return { charged: 0, alreadyCharged: true };
    s.coins = coins;
    doc(documentId).coinsCharged = (doc(documentId).coinsCharged as number) + coins;
    return { charged: coins, alreadyCharged: false };
  });
  billing.releaseFullDocument.mockResolvedValue({ released: 0 });
  billing.reholdFullDocument.mockImplementation(async (_u: string, documentId: string, _price: number, options?: { onHeld?: (tx: unknown) => Promise<void> }) => {
    await options?.onHeld?.(fakeDb);
    doc(documentId).status = "running";
    return { price: 0, wallet: {} };
  });
  schedule.requestAdvance.mockResolvedValue("requested");
  store.loadSelectedPapers.mockResolvedValue({ papers: [{ id: "p1" }, { id: "p2" }, { id: "p3" }] });
  writers.writePrelims.mockResolvedValue({ content: "Dedication", rawContent: JSON.stringify({ dedication: "To God", acknowledgement: "Thanks" }), model: "m" });
  writers.writeChapter.mockImplementation(async (_ctx: unknown, segment: { number: number; title: string }) => output(`## Chapter ${segment.number}: ${segment.title}\n\nText [[cite:p1@-]].`));
  writers.fitUpload.mockImplementation(async (_ctx: unknown, segment: { number: number; title: string }) => ({
    ...output(`## Chapter ${segment.number}: ${segment.title}\n\nStudent text.`),
    references: [],
    checks: { required_sections_present: true, missing_sections: [], section_order_matches: true, tables_figures_captioned: true, objectives_addressed: null, suggestions: [], kept_original: false },
  }));
  writers.writeAbstract.mockResolvedValue({ content: "Abstract", rawContent: JSON.stringify({ abstract: "This study…", keywords: ["credit"] }), model: "m" });
  writers.runConsistency.mockResolvedValue({ content: "No issues found.", rawContent: "{}", checks: { issues: [], placeholders: [], numbering_ok: true }, fixes: [], model: "m" });
  writers.extractMemory.mockImplementation(async (_ctx: unknown, input: { memory: object }) => ({ ...input.memory, key_terms: ["credit"] }));
});

/* ---------------------------------------------------------------- tests */

describe("starting a full document", () => {
  it("freezes the plan and sources, holds the price and schedules the first segment", async () => {
    const id = await start();
    expect(segments(id).map((s) => [s.key, s.kind, s.status])).toEqual([
      ["prelims", "write", "queued"],
      ["ch1", "write", "queued"],
      ["ch2", "write", "queued"],
      ["ch3", "fit_upload", "queued"],
      ["ch4", "fit_upload", "queued"],
      ["ch5", "write", "queued"],
      ["abstract", "write", "queued"],
      ["consistency", "check", "queued"],
    ]);
    expect(doc(id).status).toBe("running");
    expect((doc(id).setup as { sourceOrder: { paperIds: string[] }; price: number }).sourceOrder.paperIds).toEqual(["p1", "p2", "p3"]);
    expect(billing.reserveFullDocument).toHaveBeenCalledWith(USER, id, "full-project", { previewOf: expect.any(Function) });
    expect(schedule.requestAdvance).toHaveBeenCalledWith(id, expect.any(Function), "documents", {});
  });

  it("refuses without enough sources, without a brief, or with a document already in progress", async () => {
    seedProject("masters-dissertation");
    billing.canStartFullDocument.mockResolvedValue({ ok: true, action: "full-dissertation", price: 5000, fullPrice: 5000, preview: false, reason: null, wallet: {} });
    const few = await runner.startFullDocument(USER, "proj-1", SETUP);
    expect(few).toMatchObject({ ok: false, reason: "SOURCES" });

    seedProject("undergraduate-project");
    tables.project[0].briefConfirmedAt = null;
    billing.canStartFullDocument.mockResolvedValue({ ok: true, action: "full-project", price: 1000, fullPrice: 1000, preview: false, reason: null, wallet: {} });
    expect(await runner.startFullDocument(USER, "proj-1", SETUP)).toMatchObject({ ok: false, reason: "BRIEF" });

    const id = await start();
    expect(await runner.startFullDocument(USER, "proj-1", SETUP)).toMatchObject({ ok: false, reason: "RUNNING", documentId: id });
  });

  it("passes on a plan lock", async () => {
    seedProject("phd-thesis");
    billing.canStartFullDocument.mockResolvedValue({ ok: false, action: "full-thesis", price: 9000, fullPrice: 9000, preview: false, reason: "NEED_UPGRADE", message: "Upgrade", wallet: null });
    expect(await runner.startFullDocument(USER, "proj-1", SETUP)).toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
    expect(tables.fullDocument).toHaveLength(0);
  });
});

describe("methodology and results without the student's data", () => {
  it("writes them as labelled drafts and finishes without waiting for an upload", async () => {
    requireUploads = false;
    try {
      const id = await start();
      expect(seg(id, "ch3").kind).toBe("write");
      expect(seg(id, "ch4").kind).toBe("write");
      await runUntilStop(id);
      expect(doc(id).status).toBe("complete");
      expect(segments(id).some((s) => s.status === "awaiting_upload")).toBe(false);
    } finally {
      requireUploads = true;
    }
  });
});

describe("running segments", () => {
  it("writes in order, waits for both uploads, then finishes and charges exactly the price", async () => {
    const id = await start();
    await runUntilStop(id);
    expect(segments(id).map((s) => s.status)).toEqual(["complete", "complete", "complete", "awaiting_upload", "queued", "queued", "queued", "queued"]);
    expect(doc(id).status).toBe("awaiting_upload");
    expect(seg(id, "ch2").memory).toMatchObject({ key_terms: ["credit"] });

    // Chapter Three attached and ready: it runs, then the document waits for Chapter Four.
    tables.projectFile.push({ id: "f3", userId: USER, projectId: "proj-1", status: "ready", role: "material" });
    expect(await runner.attachChapterUpload(USER, id, "ch3", "f3")).toEqual({ ok: true });
    expect(tables.projectFile[0].role).toBe("chapter_upload");
    expect(doc(id).status).toBe("running");
    await runUntilStop(id);
    expect(seg(id, "ch3").status).toBe("complete");
    expect(seg(id, "ch5").status).toBe("queued");
    expect(doc(id).status).toBe("awaiting_upload");

    // Chapter Four attached while processing: the run resumes when the file is ready.
    tables.projectFile.push({ id: "f4", userId: USER, projectId: "proj-1", status: "processing", role: "material" });
    await runner.attachChapterUpload(USER, id, "ch4", "f4");
    expect(doc(id).status).toBe("awaiting_upload");
    tables.projectFile[1].status = "ready";
    schedule.requestAdvance.mockClear();
    await runner.chapterUploadReady("f4");
    expect(schedule.requestAdvance).toHaveBeenCalledWith(id, expect.any(Function), "documents", {});
    await runUntilStop(id);

    expect(doc(id).status).toBe("complete");
    expect(doc(id).coinsCharged).toBe(1000);
    const out = tables.generation.find((g) => g.id === doc(id).outputId)!;
    expect(out.task).toBe("full-document");
    expect(out.content).toMatch(/^## Chapter 1:[\s\S]*## Chapter 5:/);
    expect((out.references as { ownChapters: string[] }).ownChapters).toEqual(["chapter-3", "chapter-4"]);
    expect(billing.releaseFullDocument).toHaveBeenCalledWith(id);
    // Chapter Five and the abstract were written with Chapters Three and Four done.
    const ch5Done = writers.writeChapter.mock.calls.find((c) => (c[1] as { key: string }).key === "ch5")![2] as { done: { key: string }[] };
    expect(ch5Done.done.map((d) => d.key)).toEqual(expect.arrayContaining(["ch3", "ch4"]));
  });

  it("retries a failed segment once, then fails the document and releases the coins", async () => {
    const id = await start();
    writers.writePrelims.mockRejectedValueOnce(new Error("boom"));
    expect(await runner.advanceOnce(id)).toEqual({ continue: true });
    expect(seg(id, "prelims").status).toBe("queued");
    writers.writePrelims.mockRejectedValueOnce(new Error("boom again"));
    expect(await runner.advanceOnce(id)).toEqual({ continue: false });
    expect(seg(id, "prelims").status).toBe("failed");
    expect(doc(id).status).toBe("failed");
    expect(billing.releaseFullDocument).toHaveBeenCalledWith(id);

    expect(await runner.retryDocument(USER, id)).toEqual({ ok: true });
    expect(seg(id, "prelims")).toMatchObject({ status: "queued", attempts: 0 });
    expect(doc(id).status).toBe("running");
  });

  it("asks for a new file when an uploaded chapter has no readable text", async () => {
    const id = await start();
    await runUntilStop(id);
    tables.projectFile.push({ id: "f3", userId: USER, projectId: "proj-1", status: "ready", role: "material" });
    await runner.attachChapterUpload(USER, id, "ch3", "f3");
    writers.fitUpload.mockRejectedValueOnce(new GenerationInputError("unreadable"));
    await runUntilStop(id);
    expect(seg(id, "ch3")).toMatchObject({ status: "awaiting_upload", uploadFileIds: [], error: "unreadable" });
    expect(doc(id).status).toBe("awaiting_upload");
  });

  it("stops charging and running once cancelled", async () => {
    const id = await start();
    await runner.advanceOnce(id);
    expect(await runner.cancelDocument(USER, id)).toEqual({ ok: true });
    expect(doc(id).status).toBe("cancelled");
    expect(billing.releaseFullDocument).toHaveBeenCalledWith(id);
    expect(await runner.advanceOnce(id)).toEqual({ continue: false });
    expect(await runner.cancelDocument(USER, id)).toMatchObject({ ok: false });
  });
});

describe("higher-degree approvals", () => {
  beforeEach(() => {
    billing.canStartFullDocument.mockResolvedValue({ ok: true, action: "full-dissertation", price: 5000, fullPrice: 5000, preview: false, reason: null, wallet: {} });
    store.loadSelectedPapers.mockResolvedValue({ papers: Array.from({ length: 15 }, (_, i) => ({ id: `p${i}` })) });
  });

  it("waits for approval after each written chapter; rewrites are free and limited to two", async () => {
    const id = await start("masters-dissertation");
    await runUntilStop(id);
    expect(seg(id, "ch1").status).toBe("awaiting_approval");
    expect(doc(id).status).toBe("awaiting_approval");
    const charged = doc(id).coinsCharged as number;

    expect(await runner.rewriteSegment(USER, id, "ch1", "Expand the background")).toEqual({ ok: true });
    await runUntilStop(id);
    const lastCall = writers.writeChapter.mock.calls.at(-1)![2] as { revision?: { instructions: string } };
    expect(lastCall.revision?.instructions).toBe("Expand the background");
    expect(doc(id).coinsCharged).toBe(charged);
    expect(await runner.rewriteSegment(USER, id, "ch1", "Shorter")).toEqual({ ok: true });
    await runUntilStop(id);
    expect(await runner.rewriteSegment(USER, id, "ch1", "Again")).toMatchObject({ ok: false });

    expect(await runner.approveSegment(USER, id, "ch1")).toEqual({ ok: true });
    expect(seg(id, "ch1").status).toBe("complete");
    await runUntilStop(id);
    expect(seg(id, "ch2").status).toBe("awaiting_approval");
    expect(await runner.approveSegment(USER, id, "ch1")).toMatchObject({ ok: false });
  });
});

describe("Free-plan preview", () => {
  beforeEach(() => {
    billing.canStartFullDocument.mockResolvedValue({ ok: true, action: "full-project", price: 46, fullPrice: 1000, preview: true, reason: null, wallet: {} });
    billing.reserveFullDocument.mockImplementation(async (_u: string, documentId: string, _a: string, options: { previewOf: (full: number) => number }) => {
      const price = options.previewOf(1000);
      doc(documentId).coinsReserved = price;
      return { price, wallet: {}, preview: true };
    });
  });

  it("writes the preliminary pages and Chapter One only, charging just their shares", async () => {
    const id = await start();
    expect(segments(id).map((s) => [s.key, s.status])).toEqual([
      ["prelims", "queued"],
      ["ch1", "queued"],
      ["ch2", "locked"],
      ["ch3", "locked"],
      ["ch4", "locked"],
      ["ch5", "locked"],
      ["abstract", "locked"],
      ["consistency", "locked"],
    ]);
    expect(doc(id).setup).toMatchObject({ price: 1000, preview: true });
    const held = doc(id).coinsReserved as number;
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThan(1000);

    await runUntilStop(id);
    expect(doc(id).status).toBe("preview");
    expect(writers.writeChapter).toHaveBeenCalledTimes(1);
    expect(writers.writeAbstract).not.toHaveBeenCalled();
    expect(doc(id).coinsCharged).toBe(held);
    const out = tables.generation.find((g) => g.id === doc(id).outputId)!;
    expect(out.content).toMatch(/^## Chapter 1:/);
    expect(out.content).not.toMatch(/Chapter 2/);
    expect(billing.releaseFullDocument).toHaveBeenCalledWith(id);
    // A preview stays the project's document in progress, and nothing runs on its own.
    expect(await runner.activeDocument(USER, "proj-1")).toMatchObject({ id, status: "preview" });
    expect(await runner.advanceOnce(id)).toEqual({ continue: false });
  });

  it("continues the same document after an upgrade, holding the rest of the price", async () => {
    const id = await start();
    await runUntilStop(id);
    const previewOutput = doc(id).outputId;
    const charged = doc(id).coinsCharged as number;

    expect(await runner.unlockPreview(USER, id)).toEqual({ ok: true });
    expect(billing.reholdFullDocument).toHaveBeenCalledWith(USER, id, 1000, expect.objectContaining({ from: "preview" }));
    expect(segments(id).filter((s) => s.status === "locked")).toHaveLength(0);
    expect(doc(id)).toMatchObject({ status: "running", outputId: null });
    expect(doc(id).setup).toMatchObject({ preview: false });

    await runUntilStop(id);
    expect(seg(id, "ch2").status).toBe("complete");
    expect(seg(id, "ch3").status).toBe("awaiting_upload");
    // Chapter One is not written or charged again.
    expect(writers.writeChapter.mock.calls.filter((c) => (c[1] as { key: string }).key === "ch1")).toHaveLength(1);
    expect((doc(id).coinsCharged as number) - charged).toBe(seg(id, "ch2").coins);
    expect(doc(id).outputId).not.toBe(previewOutput);
  });

  it("refuses to continue while the plan still has previews", async () => {
    const id = await start();
    await runUntilStop(id);
    const { GateError } = await import("@/lib/billing/errors");
    billing.reholdFullDocument.mockRejectedValueOnce(new GateError("NEED_UPGRADE", "Upgrade", null));
    expect(await runner.unlockPreview(USER, id)).toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
    expect(doc(id).status).toBe("preview");
    expect(segments(id).filter((s) => s.status === "locked").length).toBeGreaterThan(0);
  });

  it("holds only the preview share again when a preview is retried", async () => {
    const id = await start();
    writers.writePrelims.mockRejectedValue(new Error("boom"));
    await runUntilStop(id);
    expect(doc(id).status).toBe("failed");
    writers.writePrelims.mockReset();
    expect(await runner.retryDocument(USER, id)).toEqual({ ok: true });
    const price = billing.reholdFullDocument.mock.calls.at(-1)![2] as number;
    expect(price).toBe(doc(id).coinsReserved);
  });
});

describe("recovering interrupted segments", () => {
  it("retries a segment stuck in writing once, then fails the document with Try again", async () => {
    const id = await start();
    const prelims = seg(id, "prelims");
    prelims.status = "writing";
    prelims.attempts = 1;
    const later = new Date(Date.now() + 16 * 60 * 1000);
    prelims.updatedAt = new Date();
    expect(await runner.resumeStuckDocuments(later)).toMatchObject({ retried: 1, failed: 0 });
    expect(prelims.status).toBe("queued");

    prelims.status = "writing";
    prelims.attempts = 2;
    prelims.updatedAt = new Date();
    expect(await runner.resumeStuckDocuments(later)).toMatchObject({ retried: 0, failed: 1 });
    expect(prelims.status).toBe("failed");
    expect(doc(id)).toMatchObject({ status: "failed", error: expect.stringContaining("Try again") });
  });

  it("continues a running document whose hand-off was lost", async () => {
    const id = await start();
    doc(id).updatedAt = new Date();
    schedule.requestAdvance.mockClear();
    const result = await runner.resumeStuckDocuments(new Date(Date.now() + 16 * 60 * 1000));
    expect(result.continued).toBe(1);
    expect(schedule.requestAdvance).toHaveBeenCalledWith(id, expect.any(Function), "documents", {});
  });
});
