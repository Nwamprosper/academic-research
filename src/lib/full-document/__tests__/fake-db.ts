/** An in-memory stand-in for the parts of Prisma the full-document runner uses (shared by the stall tests). */
import { vi } from "vitest";

type Row = Record<string, unknown> & { id: string };
export const tables: Record<string, Row[]> = {};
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

export const fakeDb = {
  fullDocument: model("fullDocument"),
  documentSegment: model("documentSegment"),
  generation: model("generation"),
  usageEvent: model("usageEvent"),
  projectFile: model("projectFile"),
  project: model("project"),
  $transaction: vi.fn(async (arg: unknown) => (typeof arg === "function" ? (arg as (tx: unknown) => unknown)(fakeDb) : Promise.all(arg as Promise<unknown>[]))),
};

