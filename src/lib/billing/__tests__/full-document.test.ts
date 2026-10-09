import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACTION_COST_DEFAULTS, PLAN_DEFAULTS, PRICING_DEFAULTS, type ActionId } from "../defaults";

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  user: {} as Row,
  wallet: null as Row | null,
  ledger: [] as Row[],
  generations: [] as Row[],
  docs: [] as Row[],
  segments: [] as Row[],
}));

function applyData(target: Row, data: Row) {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === "object" && "increment" in (value as Row)) target[key] = (target[key] as number) + ((value as { increment: number }).increment ?? 0);
    else if (value !== undefined) target[key] = value;
  }
  target.updatedAt = new Date(((target.updatedAt as Date | undefined)?.getTime() ?? 0) + 1);
}

const fakeDb = vi.hoisted(() => {
  const terminal = (status: unknown, where: Row) => ((where.status as { notIn?: string[] } | undefined)?.notIn ?? []).includes(status as string);
  const db = {
    user: { findUniqueOrThrow: async () => store.user, update: async () => store.user },
    coinWallet: {
      upsert: async ({ create }: { create: Row }) => {
        store.wallet ??= {
          id: "w1",
          balance: 0,
          monthBalance: 0,
          monthlyPool: 0,
          monthResetAt: null,
          spentMonth: 0,
          spentTotal: 0,
          freeGranted: false,
          cycleCoins: 0,
          reminderLevel: null,
          updatedAt: new Date(0),
          ...create,
        };
        return store.wallet;
      },
      updateMany: async ({ data }: { data: Row }) => {
        applyData(store.wallet!, data);
        return { count: 1 };
      },
      update: async ({ data }: { data: Row }) => {
        applyData(store.wallet!, data);
        return store.wallet;
      },
    },
    coinLedger: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: `t${store.ledger.length}`, createdAt: new Date(), ...data };
        store.ledger.push(row);
        return row;
      },
      findFirst: async ({ where }: { where: Row }) =>
        store.ledger.find((t) => t.userId === where.userId && (where.note === undefined || t.note === where.note) && (t.coins as number) < 0) ?? null,
      findMany: async () => store.ledger.slice(-5).reverse(),
    },
    entitlement: { findMany: async () => [] },
    generation: { findMany: async () => store.generations, findFirst: async () => null },
    fullDocument: {
      findMany: async ({ where }: { where: Row }) =>
        store.docs.filter((d) => d.userId === where.userId && !terminal(d.status, where) && (!where.id || d.id !== (where.id as { not: string }).not)),
      findFirst: async ({ where }: { where: Row }) => store.docs.find((d) => d.id === where.id && d.userId === where.userId) ?? null,
      findUnique: async ({ where }: { where: Row }) => store.docs.find((d) => d.id === where.id) ?? null,
      findUniqueOrThrow: async ({ where }: { where: Row }) => {
        const doc = store.docs.find((d) => d.id === where.id);
        if (!doc) throw new Error("not found");
        return doc;
      },
      update: async ({ where, data }: { where: Row; data: Row }) => {
        const doc = store.docs.find((d) => d.id === where.id)!;
        applyData(doc, data);
        return doc;
      },
    },
    documentSegment: {
      findFirst: async ({ where }: { where: Row }) => store.segments.find((s) => s.id === where.id && s.documentId === where.documentId) ?? null,
      update: async ({ where, data }: { where: Row; data: Row }) => {
        const segment = store.segments.find((s) => s.id === where.id)!;
        applyData(segment, data);
        return segment;
      },
    },
    $queryRaw: async () => [],
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return db;
});

vi.mock("@/lib/db", () => ({ db: fakeDb }));
vi.mock("@/lib/security/rate-limit", () => ({ takeRateHit: async () => true }));
vi.mock("../config", () => ({
  getPlanConfig: async (plan: string) => ({ ...(PLAN_DEFAULTS[plan as keyof typeof PLAN_DEFAULTS] ?? PLAN_DEFAULTS.free) }),
  getActionCost: async (action: ActionId) => ACTION_COST_DEFAULTS[action] ?? 0,
  getPackage: async () => null,
  getPricing: async () => PRICING_DEFAULTS,
}));

import { GateError } from "../errors";
import {
  canStartFullDocument,
  chargeSegment,
  defaultPreviewPricer,
  FullDocumentBillingError,
  fullDocumentActionFor,
  reholdFullDocument,
  releaseFullDocument,
  reserveFullDocument,
  segmentChargeNote,
  segmentShares,
} from "../full-document";
import { canPerform } from "../gate";
import { WORK_TYPES } from "@/lib/work-types";

const PROJECT = ACTION_COST_DEFAULTS["full-project"];
const PAPER = ACTION_COST_DEFAULTS["full-paper"];
const PROPOSAL = ACTION_COST_DEFAULTS["full-proposal"];

function setUser(plan: "free" | "paid", wallet: Partial<Row> = {}, user: Partial<Row> = {}) {
  store.user = { id: "u1", plan, planStatus: "active", emailVerified: new Date(), reverifyRequiredAt: null, freeDocumentType: null, ...user };
  const balance = plan === "free" ? 150 : 10_000;
  store.wallet = {
    id: "w1",
    userId: "u1",
    balance,
    monthBalance: 0,
    monthlyPool: 0,
    monthResetAt: null,
    spentMonth: 0,
    spentTotal: 0,
    freeGranted: true,
    cycleCoins: balance,
    reminderLevel: null,
    updatedAt: new Date(1),
    ...wallet,
  };
}

function addDoc(over: Row = {}): Row {
  const doc = { id: `d${store.docs.length + 1}`, userId: "u1", status: "setup", coinAction: "full-project", coinsReserved: 0, coinsCharged: 0, updatedAt: new Date(1), ...over };
  store.docs.push(doc);
  return doc;
}

function addSegment(documentId: string, over: Row = {}): Row {
  const segment = { id: `s${store.segments.length + 1}`, documentId, generationId: `g${store.segments.length + 1}`, coins: 0, updatedAt: new Date(1), ...over };
  store.segments.push(segment);
  return segment;
}

beforeEach(() => {
  store.ledger = [];
  store.generations = [];
  store.docs = [];
  store.segments = [];
  setUser("paid");
});

describe("fullDocumentActionFor", () => {
  it("maps every work type to its full-document key, or null when not offered", () => {
    expect(Object.fromEntries(WORK_TYPES.map((t) => [t, fullDocumentActionFor(t)]))).toEqual({
      general: "full-document",
      "undergraduate-project": "full-project",
      "nd-project": "full-project",
      "masters-dissertation": "full-dissertation",
      "phd-thesis": "full-thesis",
      "research-proposal": "full-proposal",
      "seminar-paper": "full-paper",
      "term-paper": "full-paper",
      "literature-review": null,
      "journal-article": "full-paper",
      "conference-paper": "full-paper",
      "grant-proposal": "full-proposal",
      "technical-report": "full-paper",
      "case-study": "full-paper",
      "capstone-project": "full-project",
      "institution-document": "full-paper",
      "it-report": null,
      presentation: null,
    });
  });
});

describe("canStartFullDocument", () => {
  it("offers Free a preview and refuses higher degrees on Free", async () => {
    setUser("free");
    expect(await canStartFullDocument("u1", "undergraduate-project", { previewOf: () => 120 })).toMatchObject({ ok: true, preview: true, price: 120, fullPrice: PROJECT });
    expect(await canStartFullDocument("u1", "undergraduate-project", { previewOf: () => 151 })).toMatchObject({ ok: false, reason: "OUT_OF_COINS", price: 151 });
    expect(await canStartFullDocument("u1", "masters-dissertation")).toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
  });

  it("allows every type with a package, priced in full", async () => {
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: true, preview: false, price: PROJECT, fullPrice: PROJECT });
    expect(await canStartFullDocument("u1", "phd-thesis")).toMatchObject({ ok: true, action: "full-thesis", price: ACTION_COST_DEFAULTS["full-thesis"] });
    for (const type of ["nd-project", "research-proposal", "seminar-paper", "journal-article", "general"]) {
      expect((await canStartFullDocument("u1", type)).ok, type).toBe(true);
    }
  });

  it("is not offered for the IT report, presentations and the literature review", async () => {
    for (const type of ["it-report", "presentation", "literature-review"]) {
      expect(await canStartFullDocument("u1", type)).toMatchObject({ ok: false, action: null, reason: "NOT_OFFERED" });
    }
  });

  it("needs the coins to cover the whole price, after coins already held", async () => {
    setUser("paid", { balance: PROJECT - 1 });
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: false, reason: "OUT_OF_COINS" });
    setUser("paid", { balance: PROJECT + 1000 });
    addDoc({ status: "awaiting_upload", coinsReserved: 2000, coinsCharged: 500 });
    // 5000 - (2000 - 500) = 3500 < 4000
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: false, reason: "OUT_OF_COINS" });
    expect(await canStartFullDocument("u1", "seminar-paper")).toMatchObject({ ok: true, price: PAPER });
  });

  it("checks the account first", async () => {
    setUser("paid", {}, { emailVerified: null });
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: false, reason: "EMAIL_UNVERIFIED" });
    setUser("paid", {}, { reverifyRequiredAt: new Date() });
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: false, reason: "EMAIL_UNVERIFIED" });
  });
});

describe("reserveFullDocument", () => {
  it("holds the price on the document, idempotently, without moving coins", async () => {
    const doc = addDoc();
    expect(await reserveFullDocument("u1", doc.id as string, "full-project")).toMatchObject({ price: PROJECT });
    expect(doc).toMatchObject({ coinsReserved: PROJECT, coinAction: "full-project" });
    expect(await reserveFullDocument("u1", doc.id as string, "full-project")).toMatchObject({ price: PROJECT });
    expect(store.wallet).toMatchObject({ balance: 10_000 });
    expect(store.ledger).toEqual([]);
  });

  it("makes the hold count against other documents and actions", async () => {
    setUser("paid", { balance: PROJECT + 600 });
    await reserveFullDocument("u1", addDoc().id as string, "full-project");
    const second = addDoc();
    const error = await reserveFullDocument("u1", second.id as string, "full-project").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GateError);
    expect((error as GateError).reason).toBe("OUT_OF_COINS");
    expect(second.coinsReserved).toBe(0);
    expect(await canPerform("u1", "lit-review")).toMatchObject({ ok: true });
    expect(await canPerform("u1", "it-report")).toMatchObject({ ok: false, reason: "OUT_OF_COINS" });
  });

  it("refuses missing or finished documents", async () => {
    await expect(reserveFullDocument("u1", "nope", "full-project")).rejects.toBeInstanceOf(FullDocumentBillingError);
    const done = addDoc({ status: "cancelled" });
    await expect(reserveFullDocument("u1", done.id as string, "full-project")).rejects.toMatchObject({ code: "FINISHED" });
  });
});

describe("chargeSegment", () => {
  it("charges the share and records a ledger row", async () => {
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-project");
    const segment = addSegment(doc.id as string);
    const result = await chargeSegment("u1", doc.id as string, segment.id as string, 600);
    expect(result).toMatchObject({ charged: 600, alreadyCharged: false });
    expect(store.wallet).toMatchObject({ balance: 9_400, spentTotal: 600 });
    expect(doc.coinsCharged).toBe(600);
    expect(segment.coins).toBe(600);
    expect(store.ledger.at(-1)).toMatchObject({
      userId: "u1",
      action: "full-project",
      reason: "spend",
      coins: -600,
      generationId: segment.generationId,
      note: segmentChargeNote(doc.id as string, segment.id as string),
      balanceAfter: { balance: 9_400, month: 0 },
    });
  });

  it("spends a monthly pool first", async () => {
    setUser("paid", { balance: 1000, monthBalance: 5000, monthlyPool: 5000 });
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-project");
    await chargeSegment("u1", doc.id as string, addSegment(doc.id as string).id as string, 300);
    expect(store.wallet).toMatchObject({ balance: 1000, monthBalance: 4700, spentMonth: 300 });
  });

  it("is idempotent per segment", async () => {
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-project");
    const segment = addSegment(doc.id as string);
    await chargeSegment("u1", doc.id as string, segment.id as string, 300);
    expect(await chargeSegment("u1", doc.id as string, segment.id as string, 300)).toMatchObject({ charged: 0, alreadyCharged: true });
    expect(store.wallet!.balance).toBe(9_700);
    expect(store.ledger.filter((t) => (t.coins as number) < 0)).toHaveLength(1);
  });

  it("never charges more than the document still holds", async () => {
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-proposal");
    const a = addSegment(doc.id as string);
    const b = addSegment(doc.id as string);
    await chargeSegment("u1", doc.id as string, a.id as string, PROPOSAL - 100);
    expect(await chargeSegment("u1", doc.id as string, b.id as string, 500)).toMatchObject({ charged: 100 });
    expect(doc.coinsCharged).toBe(PROPOSAL);
    expect(await chargeSegment("u1", doc.id as string, addSegment(doc.id as string).id as string, 5)).toMatchObject({ charged: 0 });
  });

  it("lets the balance go negative within the bounded rule, so a segment is never cut off", async () => {
    const doc = addDoc({ coinsReserved: PROJECT });
    setUser("paid", { balance: 20 });
    expect(await chargeSegment("u1", doc.id as string, addSegment(doc.id as string).id as string, 50)).toMatchObject({ charged: 50 });
    expect(store.wallet!.balance).toBe(-30);
  });

  it("charges nothing for a missing segment or another user's document", async () => {
    const doc = addDoc({ userId: "u2", coinsReserved: 100 });
    await expect(chargeSegment("u1", doc.id as string, "s1", 10)).rejects.toBeInstanceOf(FullDocumentBillingError);
    const mine = addDoc({ coinsReserved: 100 });
    await expect(chargeSegment("u1", mine.id as string, "missing", 10)).rejects.toBeInstanceOf(FullDocumentBillingError);
    expect(store.ledger).toEqual([]);
  });
});

describe("releaseFullDocument", () => {
  it("releases the unused hold", async () => {
    setUser("paid", { balance: PROJECT + 500 });
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-project");
    await chargeSegment("u1", doc.id as string, addSegment(doc.id as string).id as string, 1000);
    expect((await canStartFullDocument("u1", "undergraduate-project")).ok).toBe(false);
    expect(await releaseFullDocument(doc.id as string)).toEqual({ released: PROJECT - 1000 });
    expect(doc).toMatchObject({ coinsReserved: 1000, coinsCharged: 1000 });
    expect(store.wallet!.balance).toBe(PROJECT - 500);
    expect(await releaseFullDocument(doc.id as string)).toEqual({ released: 0 });
  });

  it("stops holding coins once the document is finished, even before release", async () => {
    setUser("paid", { balance: PROJECT });
    addDoc({ status: "failed", coinsReserved: PROJECT, coinsCharged: 200 });
    expect((await canStartFullDocument("u1", "undergraduate-project")).ok).toBe(true);
  });
});

describe("Free previews", () => {
  it("holds only the preview share on Free and the whole price with a package", async () => {
    setUser("free");
    const doc = addDoc();
    expect(await reserveFullDocument("u1", doc.id as string, "full-project", { previewOf: () => 100 })).toMatchObject({ price: 100, preview: true });
    expect(doc.coinsReserved).toBe(100);
    setUser("paid");
    const paid = addDoc();
    expect(await reserveFullDocument("u1", paid.id as string, "full-project", { previewOf: () => 100 })).toMatchObject({ price: PROJECT, preview: false });
  });

  it("continues a preview only with a package, holding what is still owed", async () => {
    setUser("free");
    const doc = addDoc({ status: "preview", coinsReserved: 100, coinsCharged: 100 });
    await expect(reholdFullDocument("u1", doc.id as string, PROJECT, { from: "preview" })).rejects.toMatchObject({ reason: "NEED_UPGRADE" });
    expect(doc.status).toBe("preview");

    setUser("paid", { balance: 1000 });
    await expect(reholdFullDocument("u1", doc.id as string, PROJECT, { from: "preview" })).rejects.toMatchObject({ reason: "OUT_OF_COINS" });

    setUser("paid");
    let held = false;
    expect(await reholdFullDocument("u1", doc.id as string, PROJECT, { from: "preview", onHeld: async () => void (held = true) })).toMatchObject({ price: PROJECT - 100 });
    expect(held).toBe(true);
    expect(doc).toMatchObject({ status: "running", coinsReserved: PROJECT, coinsCharged: 100 });
    await expect(reholdFullDocument("u1", doc.id as string, PROJECT, { from: "preview" })).rejects.toMatchObject({ code: "FINISHED" });
  });

  it("prices the default preview from the work type's template, well below the full price", () => {
    const price = defaultPreviewPricer("full-project", "undergraduate-project")(PROJECT);
    expect(price).toBeGreaterThan(0);
    expect(price).toBeLessThan(PROJECT / 2);
  });
});

describe("segmentShares", () => {
  const project = [
    { key: "prelims", kind: "write" as const },
    { key: "ch1", kind: "write" as const, wordRange: [2000, 3000] as [number, number] },
    { key: "ch2", kind: "write" as const, wordRange: [3500, 5000] as [number, number] },
    { key: "ch3", kind: "fit_upload" as const },
    { key: "ch4", kind: "fit_upload" as const },
    { key: "ch5", kind: "write" as const, wordRange: [1500, 2500] as [number, number] },
    { key: "abstract", kind: "write" as const },
    { key: "consistency", kind: "check" as const },
  ];

  it("sums exactly to the price and weights chapters by word range", () => {
    const shares = segmentShares("full-project", project, 180);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(180);
    const [prelims, ch1, ch2, ch3, ch4, ch5, abstract, consistency] = shares;
    expect(prelims).toBeCloseTo(180 * 0.04, -0.5);
    expect(abstract).toBeCloseTo(180 * 0.03, -0.5);
    expect(consistency).toBeCloseTo(180 * 0.05, -0.5);
    expect([ch3, ch4].every((s) => Math.abs(s - 180 * 0.06) <= 1)).toBe(true);
    expect(ch2).toBeGreaterThan(ch1);
    expect(ch1).toBeGreaterThan(ch5);
    expect(ch2 / ch1).toBeCloseTo(4250 / 2500, 1);
  });

  it("defaults to the configured price", () => {
    expect(segmentShares("full-project", project).reduce((a, b) => a + b, 0)).toBe(PROJECT);
  });

  it("sums exactly for every price and plan shape", () => {
    for (const price of [0, 1, 7, 70, 89, 90, 120, 351, 500, 1001, 9000]) {
      for (const segments of [project, project.slice(1, 3), [{ key: "consistency", kind: "check" as const }], [{ key: "ch3", kind: "fit_upload" as const }, { key: "abstract", kind: "write" as const }]]) {
        const shares = segmentShares("full-thesis", segments, price);
        expect(shares).toHaveLength(segments.length);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(price);
        expect(shares.every((s) => Number.isInteger(s) && s >= 0)).toBe(true);
      }
    }
    expect(segmentShares("full-paper", [])).toEqual([]);
  });
});
