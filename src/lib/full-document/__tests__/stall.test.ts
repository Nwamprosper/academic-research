import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fullDocumentActionFor } from "@/lib/billing/full-document-pricing";
import { resolveLayout } from "@/lib/templates/layout";
import { fakeDb, tables } from "./fake-db";

/**
 * Stall guarantees for every full-document type: a stage that fails halfway, a stage that needs the student,
 * and a stage that runs out of time each end in a visible final state (Failed, Needs Input) with a message,
 * and Retry or a way forward.
 */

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
vi.mock("@/lib/templates/project-layout", () => ({
  resolveProjectLayout: async (input: { kind: "full-document"; project: { projectType: string | null } }) => ({
    layout: resolveLayout({ kind: input.kind, workType: input.project.projectType }),
    guide: null,
  }),
}));

const runner = await import("../runner");
const { E } = { E: (await import("@/lib/copy/full-document")).FULL_DOCUMENT_COPY.errors };

const USER = "user-1";
const BRIEF = { title_or_topic: "Microfinance in Lagos", institution: "Uni", department: "Economics" };
const SETUP = { studyType: "quantitative" as const, supervisor: "", researchQuestions: [], hypotheses: [], instructions: "" };

/** Every work type that has a full document, with whether its template takes an optional chapter upload. */
const TYPES: { type: string; upload: string | null }[] = [
  { type: "general", upload: null },
  { type: "undergraduate-project", upload: "ch3" },
  { type: "nd-project", upload: "ch3" },
  { type: "capstone-project", upload: "ch3" },
  { type: "masters-dissertation", upload: "ch3" },
  { type: "phd-thesis", upload: "ch3" },
  { type: "research-proposal", upload: null },
  { type: "grant-proposal", upload: null },
  { type: "seminar-paper", upload: null },
  { type: "term-paper", upload: null },
  { type: "technical-report", upload: null },
  { type: "case-study", upload: null },
  { type: "institution-document", upload: null },
  { type: "journal-article", upload: null },
  { type: "conference-paper", upload: null },
];

function seedProject(projectType: string, confirmed = true) {
  tables.project = [
    { id: "proj-1", userId: USER, topic: "Microfinance", title: "Microfinance in Lagos", projectType, formatCache: null, briefJson: BRIEF, briefConfirmedAt: confirmed ? new Date() : null, citationStyle: "apa" },
  ];
}

const output = (text: string) => ({ content: text, rawContent: text, references: [], model: "m" });
const segments = (id: string) => tables.documentSegment.filter((s) => s.documentId === id).sort((a, b) => (a.order as number) - (b.order as number));
const seg = (id: string, key: string) => segments(id).find((s) => s.key === key)!;
const doc = (id: string) => tables.fullDocument.find((d) => d.id === id)!;

async function start(type: string) {
  seedProject(type);
  const result = await runner.startFullDocument(USER, "proj-1", SETUP);
  if (!result.ok) throw new Error(result.message);
  return result.documentId;
}

async function runUntilStop(id: string, max = 30) {
  for (let i = 0; i < max; i++) if (!(await runner.advanceOnce(id)).continue) return;
}

/** Runs the document on, approving each chapter a higher-degree document stops at, until it settles. */
async function drive(id: string) {
  for (let i = 0; i < 12; i++) {
    await runUntilStop(id);
    const waiting = segments(id).find((s) => s.status === "awaiting_approval");
    if (doc(id).status !== "awaiting_approval" || !waiting) return;
    await runner.approveSegment(USER, id, waiting.key as string);
  }
}

/** The first written chapter that is not Chapter One: where each test breaks things. */
const BREAK_AT = "ch2";

beforeEach(() => {
  for (const key of Object.keys(tables)) delete tables[key];
  tables.projectFile = [];
  tables.documentSegment = [];
  tables.fullDocument = [];
  tables.generation = [];
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  billing.chargeSegment.mockImplementation(async (_u: string, documentId: string, segmentId: string, coins: number) => {
    const s = tables.documentSegment.find((r) => r.id === segmentId)!;
    if ((s.coins as number) > 0) return { charged: 0, alreadyCharged: true };
    s.coins = coins;
    doc(documentId).coinsCharged = (doc(documentId).coinsCharged as number) + coins;
    return { charged: coins, alreadyCharged: false };
  });
  billing.releaseFullDocument.mockResolvedValue({ released: 0 });
  billing.reserveFullDocument.mockResolvedValue({ price: 1000, wallet: {} });
  billing.reholdFullDocument.mockImplementation(async (_u: string, documentId: string) => {
    doc(documentId).status = "running";
    return { price: 0, wallet: {} };
  });
  schedule.requestAdvance.mockResolvedValue("requested");
  store.loadSelectedPapers.mockResolvedValue({ papers: Array.from({ length: 30 }, (_, i) => ({ id: `p${i}` })) });
  writers.writePrelims.mockResolvedValue({ content: "Dedication", rawContent: JSON.stringify({ dedication: "To God", acknowledgement: "Thanks" }), model: "m" });
  writers.writeChapter.mockImplementation(async (_ctx: unknown, segment: { number: number; title: string }) => output(`## Chapter ${segment.number}: ${segment.title}\n\nText.`));
  writers.fitUpload.mockImplementation(async (_ctx: unknown, segment: { number: number; title: string }) => ({ ...output(`## Chapter ${segment.number}: ${segment.title}\n\nStudent text.`), references: [] }));
  writers.writeAbstract.mockResolvedValue({ content: "Abstract", rawContent: "{}", model: "m" });
  writers.runConsistency.mockResolvedValue({ content: "No issues.", rawContent: "{}", checks: { issues: [], placeholders: [], numbering_ok: true }, fixes: [], model: "m" });
  writers.extractMemory.mockImplementation(async (_ctx: unknown, input: { memory: object }) => input.memory);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(TYPES)("$type full document", ({ type, upload }) => {
  const action = fullDocumentActionFor(type)!;
  beforeEach(() => {
    billing.canStartFullDocument.mockResolvedValue({ ok: true, action, price: 1000, fullPrice: 1000, preview: false, reason: null, wallet: {} });
  });

  it("fails visibly when a stage breaks halfway, logs the real cause, and Retry carries on", async () => {
    const id = await start(type);
    writers.writeChapter.mockImplementation(async (_ctx: unknown, segment: { key: string; number: number; title: string }) => {
      if (segment.key === BREAK_AT) throw new Error("provider exploded: secret-detail");
      return output(`## Chapter ${segment.number}: ${segment.title}\n\nText.`);
    });
    await drive(id);

    // A final state with a message the student can read, and nothing left "writing" or "queued" behind a dead document.
    expect(doc(id).status).toBe("failed");
    expect(doc(id).error).toBe(E.failed);
    expect(seg(id, BREAK_AT)).toMatchObject({ status: "failed", error: E.failed });
    expect(String(doc(id).error)).not.toContain("secret-detail");
    expect(segments(id).some((s) => s.status === "writing")).toBe(false);
    // The real cause is in the log, not on screen.
    const logged = vi.mocked(console.error).mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("segment_failed");
    expect(logged).toContain("secret-detail");
    // The failed generation row carries the same message.
    expect(tables.generation.some((g) => g.status === "failed" && g.error === E.failed)).toBe(true);

    writers.writeChapter.mockImplementation(async (_ctx: unknown, segment: { number: number; title: string }) => output(`## Chapter ${segment.number}: ${segment.title}\n\nText.`));
    expect(await runner.retryDocument(USER, id)).toEqual({ ok: true });
    await drive(id);
    expect(seg(id, BREAK_AT).status).toBe("complete");
  });

  it("needs input: names what is missing at the start, and waits visibly for a chapter upload or approval", async () => {
    // Nothing to write from: the start is refused with the fields it needs.
    seedProject(type, false);
    const refused = await runner.startFullDocument(USER, "proj-1", SETUP);
    expect(refused).toMatchObject({ ok: false, reason: "BRIEF", needs: [{ field: "brief" }] });
    expect(tables.fullDocument).toHaveLength(0);

    const id = await start(type);
    if (upload) {
      // The student attaches a chapter that is still processing: the document waits, says what for, and the
      // placeholder option carries on without it.
      tables.projectFile.push({ id: "f1", userId: USER, projectId: "proj-1", status: "processing", role: "material" });
      await runUntilStop(id, 1);
      expect(await runner.attachChapterUpload(USER, id, upload, "f1")).toEqual({ ok: true });
      await runUntilStop(id);
      expect(doc(id).status).toBe(type === "masters-dissertation" || type === "phd-thesis" ? "awaiting_approval" : "awaiting_upload");
      if (doc(id).status === "awaiting_approval") {
        // Higher degrees stop after every written chapter for approval: a visible prompt, not a silent wait.
        expect(segments(id).find((s) => s.status === "awaiting_approval")).toBeDefined();
        for (let i = 0; i < 4 && doc(id).status === "awaiting_approval"; i++) {
          const waiting = segments(id).find((s) => s.status === "awaiting_approval")!;
          await runner.approveSegment(USER, id, waiting.key as string);
          await runUntilStop(id);
        }
      }
      expect(seg(id, upload)).toMatchObject({ status: "awaiting_upload", kind: "fit_upload" });
      expect(doc(id).status).toBe("awaiting_upload");
      expect(await runner.continueWithPlaceholder(USER, id, upload)).toEqual({ ok: true });
      expect(seg(id, upload)).toMatchObject({ kind: "write", uploadFileIds: [] });
      await runUntilStop(id);
      expect(seg(id, upload).status).not.toBe("awaiting_upload");
      expect(writers.fitUpload).not.toHaveBeenCalled();
    } else {
      // No upload stage: the document runs straight through to a final state with no input needed.
      await runUntilStop(id);
      expect(["complete"]).toContain(doc(id).status);
    }
  });

  it("times out a stage, marks it Failed with a message and offers Retry", async () => {
    const id = await start(type);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    writers.writePrelims.mockImplementation(() => new Promise(() => {}));
    writers.writeChapter.mockImplementation(() => new Promise(() => {}));
    const advancing = runner.advanceOnce(id);
    await vi.advanceTimersByTimeAsync(240_001);
    expect(await advancing).toEqual({ continue: false });
    vi.useRealTimers();

    expect(doc(id)).toMatchObject({ status: "failed", error: E.timeout });
    const failed = segments(id).find((s) => s.status === "failed")!;
    expect(failed.error).toBe(E.timeout);
    expect(segments(id).some((s) => s.status === "writing")).toBe(false);
    expect(vi.mocked(console.error).mock.calls.map((c) => String(c[0])).join("\n")).toContain("segment_timeout");

    // Retry puts it back to work.
    writers.writePrelims.mockResolvedValue({ content: "Dedication", rawContent: JSON.stringify({ dedication: "a", acknowledgement: "b" }), model: "m" });
    writers.writeChapter.mockImplementation(async (_ctx: unknown, segment: { number: number; title: string }) => output(`## Chapter ${segment.number}: ${segment.title}\n\nText.`));
    expect(await runner.retryDocument(USER, id)).toEqual({ ok: true });
    await drive(id);
    expect(doc(id).status).toBe("complete");
  });
});

describe("recovery without anyone watching", () => {
  beforeEach(() => {
    billing.canStartFullDocument.mockResolvedValue({ ok: true, action: "full-paper", price: 1000, fullPrice: 1000, preview: false, reason: null, wallet: {} });
  });

  it("continues a lost hand-off after two minutes, and fails the document with a message after three misses", async () => {
    const id = await start("seminar-paper");
    await runner.advanceOnce(id); // prelims done; ch1 is queued and nobody asks for it
    schedule.requestAdvance.mockClear();
    const later = (minutes: number) => new Date(Date.now() + minutes * 60 * 1000);

    expect(await runner.resumeStuckDocuments(later(1))).toMatchObject({ continued: 0 });
    for (let i = 0; i < 3; i++) {
      doc(id).updatedAt = new Date();
      expect(await runner.resumeStuckDocuments(later(3))).toMatchObject({ continued: 1 });
    }
    expect(schedule.requestAdvance).toHaveBeenCalledTimes(3);
    doc(id).updatedAt = new Date();
    expect(await runner.resumeStuckDocuments(later(3))).toMatchObject({ failed: 1 });
    expect(doc(id)).toMatchObject({ status: "failed", error: E.handoff });
  });

  it("fails a document that never finished starting, and a segment left writing past the limit", async () => {
    const stuck = await start("seminar-paper");
    doc(stuck).status = "setup";
    doc(stuck).updatedAt = new Date();
    expect(await runner.resumeStuckDocuments(new Date(Date.now() + 6 * 60 * 1000))).toMatchObject({ started: 1 });
    expect(doc(stuck)).toMatchObject({ status: "failed", error: E.setupStuck });

    tables.fullDocument = [];
    tables.documentSegment = [];
    const id = await start("seminar-paper");
    const row = seg(id, "prelims");
    row.status = "writing";
    row.attempts = 2;
    row.updatedAt = new Date();
    expect(await runner.resumeStuckDocuments(new Date(Date.now() + 7 * 60 * 1000))).toMatchObject({ failed: 1 });
    expect(doc(id)).toMatchObject({ status: "failed", error: E.stuck });
  });

  it("carries on when the upload turned ready while the document was deciding to wait", async () => {
    billing.canStartFullDocument.mockResolvedValue({ ok: true, action: "full-project", price: 1000, fullPrice: 1000, preview: false, reason: null, wallet: {} });
    const id = await start("undergraduate-project");
    tables.projectFile.push({ id: "f1", userId: USER, projectId: "proj-1", status: "ready", role: "chapter_upload" });
    for (const key of ["prelims", "ch1", "ch2"]) seg(id, key).status = "complete";
    const row = seg(id, "ch3");
    row.kind = "fit_upload";
    row.uploadFileIds = ["f1"];
    doc(id).status = "awaiting_upload";
    row.status = "queued";
    // A document left waiting for a file that is already ready is picked up by the sweep.
    expect(await runner.resumeStuckDocuments(new Date())).toMatchObject({ resumed: 1 });
    expect(doc(id).status).toBe("running");
  });

  it("a failure after a chapter is saved never sends it back to be written again", async () => {
    const id = await start("seminar-paper");
    await runner.advanceOnce(id);
    const chapterCalls = writers.writeChapter.mock.calls.length;
    const original = fakeDb.fullDocument.findUnique.getMockImplementation()!;
    // The first read loads the document; the second is the post-save status check.
    fakeDb.fullDocument.findUnique.mockImplementationOnce(original).mockImplementationOnce(async () => {
      throw new Error("database blip after commit");
    });
    // prelims is already saved above; this run saves ch1 and then hits the blip while charging.
    const result = await runner.advanceOnce(id);
    expect(result).toEqual({ continue: true });
    expect(seg(id, "ch1").status).toBe("complete");
    expect(writers.writeChapter.mock.calls.length).toBe(chapterCalls + 1);
    fakeDb.fullDocument.findUnique.mockImplementation(original);
  });
});
