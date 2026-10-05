import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACTION_COST_DEFAULTS, PLAN_DEFAULTS, type ActionId } from "../defaults";

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  user: {} as Row,
  wallet: null as Row | null,
  transactions: [] as Row[],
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
    user: { findUniqueOrThrow: async () => store.user },
    coinWallet: {
      upsert: async ({ create }: { create: Row }) => {
        store.wallet ??= {
          id: "w1",
          plan: "",
          dailyBalance: 0,
          monthBalance: 0,
          freeBalance: 0,
          spentToday: 0,
          spentMonth: 0,
          spentTotal: 0,
          lastDailyRefillAt: null,
          monthResetAt: null,
          freeGranted: false,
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
    coinTransaction: {
      createMany: async ({ data }: { data: Row[] }) => {
        store.transactions.push(...data.map((d) => ({ id: `t${store.transactions.length}`, createdAt: new Date(), ...d })));
        return { count: data.length };
      },
      create: async ({ data }: { data: Row }) => {
        const row = { id: `t${store.transactions.length}`, createdAt: new Date(), ...data };
        store.transactions.push(row);
        return row;
      },
      findFirst: async ({ where }: { where: Row }) =>
        store.transactions.find((t) => t.userId === where.userId && (where.note === undefined || t.note === where.note) && (t.coins as number) < 0) ?? null,
      findMany: async () => store.transactions.slice(-8).reverse(),
    },
    generation: { findMany: async () => store.generations },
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
vi.mock("../config", () => ({
  getPlanConfig: async (plan: string) => ({ ...(PLAN_DEFAULTS[plan as keyof typeof PLAN_DEFAULTS] ?? PLAN_DEFAULTS.free) }),
  getActionCost: async (action: ActionId) => ACTION_COST_DEFAULTS[action] ?? 0,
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
import { applyPoolCharge, evaluateAction, type PlanLimits, type WalletState } from "../logic";
import { WORK_TYPES } from "@/lib/work-types";

const DAY_MS = 24 * 60 * 60 * 1000;

function setUser(plan: "free" | "student" | "pro", wallet: Partial<Row> = {}, user: Partial<Row> = {}) {
  const limits = PLAN_DEFAULTS[plan];
  store.user = { id: "u1", plan, planStatus: "active", emailVerified: new Date(), freeDocumentType: null, ...user };
  store.wallet = {
    id: "w1",
    userId: "u1",
    plan,
    dailyBalance: limits.dailyCap ?? 0,
    monthBalance: limits.monthlyPool ?? 0,
    freeBalance: limits.freeWallet ?? 0,
    spentToday: 0,
    spentMonth: 0,
    spentTotal: 0,
    lastDailyRefillAt: new Date(),
    monthResetAt: new Date(Date.now() + 20 * DAY_MS),
    freeGranted: plan === "free",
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
  store.transactions = [];
  store.generations = [];
  store.docs = [];
  store.segments = [];
  setUser("student");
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
      "technical-report": "full-paper",
      "case-study": "full-paper",
      "capstone-project": "full-project",
      "institution-document": "full-paper",
      "it-report": null,
      presentation: null,
    });
  });

  it("prices the keys from config", () => {
    expect([180, 90, 70, 120, 350, 500]).toEqual(
      (["full-project", "full-proposal", "full-paper", "full-document", "full-dissertation", "full-thesis"] as const).map((a) => ACTION_COST_DEFAULTS[a]),
    );
  });
});

describe("canStartFullDocument", () => {
  it("offers Free a preview priced at the preliminary pages and Chapter One, and refuses higher degrees on Free and Student", async () => {
    setUser("free");
    const preview = await canStartFullDocument("u1", "undergraduate-project");
    expect(preview).toMatchObject({ ok: true, preview: true, fullPrice: 180 });
    expect(preview.price).toBeGreaterThan(10);
    expect(preview.price).toBeLessThanOrEqual(60);
    expect(await canStartFullDocument("u1", "undergraduate-project", { previewOf: () => 61 })).toMatchObject({ ok: false, reason: "OUT_OF_COINS", price: 61 });
    expect(await canStartFullDocument("u1", "masters-dissertation")).toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
    setUser("student");
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: true, preview: false, price: 180, fullPrice: 180 });
    expect(await canStartFullDocument("u1", "masters-dissertation")).toMatchObject({ ok: false, reason: "NEED_UPGRADE", action: "full-dissertation" });
    expect(await canStartFullDocument("u1", "phd-thesis")).toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
  });

  it("allows every other type on Student and everything on Pro", async () => {
    for (const type of ["undergraduate-project", "nd-project", "research-proposal", "seminar-paper", "term-paper", "journal-article", "general"]) {
      expect((await canStartFullDocument("u1", type)).ok, type).toBe(true);
    }
    setUser("pro");
    expect(await canStartFullDocument("u1", "phd-thesis")).toMatchObject({ ok: true, action: "full-thesis", price: 500, reason: null });
    expect(await canStartFullDocument("u1", "masters-dissertation")).toMatchObject({ ok: true, price: 350 });
  });

  it("is not offered for the IT report, presentations and the literature review", async () => {
    for (const type of ["it-report", "presentation", "literature-review"]) {
      expect(await canStartFullDocument("u1", type)).toMatchObject({ ok: false, action: null, reason: "NOT_OFFERED" });
    }
  });

  it("ignores the daily cap: a 180-coin project starts on Student with 80 a day, even with today's coins spent", async () => {
    setUser("student", { dailyBalance: 0, spentToday: 80 });
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: true, price: 180 });
    expect((await canPerform("u1", "qa")).ok).toBe(false);
  });

  it("needs the monthly pool to cover the whole price, after coins already held", async () => {
    setUser("student", { monthBalance: 179 });
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: false, reason: "POOL_EMPTY" });
    setUser("student", { monthBalance: 300 });
    addDoc({ status: "awaiting_upload", coinsReserved: 180, coinsCharged: 40 });
    // 300 - (180 - 40) = 160 < 180
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: false, reason: "POOL_EMPTY" });
    store.generations = [{ coinCost: 100, coinAction: "lit-review" }];
    expect(await canStartFullDocument("u1", "seminar-paper")).toMatchObject({ ok: false, reason: "POOL_EMPTY" });
    store.generations = [];
    expect(await canStartFullDocument("u1", "seminar-paper")).toMatchObject({ ok: true, price: 70 });
  });

  it("checks the account first", async () => {
    setUser("student", {}, { emailVerified: null });
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: false, reason: "EMAIL_UNVERIFIED" });
    setUser("student", {}, { planStatus: "lapsed" });
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: false, reason: "NEED_UPGRADE" });
  });
});

describe("reserveFullDocument", () => {
  it("holds the price on the document, idempotently", async () => {
    const doc = addDoc();
    expect(await reserveFullDocument("u1", doc.id as string, "full-project")).toMatchObject({ price: 180 });
    expect(doc).toMatchObject({ coinsReserved: 180, coinAction: "full-project" });
    expect(await reserveFullDocument("u1", doc.id as string, "full-project")).toMatchObject({ price: 180 });
    expect(store.wallet).toMatchObject({ monthBalance: 500, dailyBalance: 80 });
    expect(store.transactions).toEqual([]);
  });

  it("makes the hold count against the pool for other documents and actions, not the daily cap", async () => {
    setUser("student", { monthBalance: 300 });
    await reserveFullDocument("u1", addDoc().id as string, "full-project");
    const second = addDoc();
    const error = await reserveFullDocument("u1", second.id as string, "full-project").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GateError);
    expect((error as GateError).reason).toBe("POOL_EMPTY");
    expect(second.coinsReserved).toBe(0);
    // 300 - 180 = 120 left in the pool: a 60-coin literature review fits; the daily cap is untouched.
    expect(await canPerform("u1", "lit-review")).toMatchObject({ ok: true });
    setUser("student", { monthBalance: 230 });
    expect(await canPerform("u1", "lit-review")).toMatchObject({ ok: false, reason: "POOL_EMPTY" });
  });

  it("refuses higher degrees on Student, and missing or finished documents", async () => {
    const doc = addDoc({ coinAction: "full-dissertation" });
    await expect(reserveFullDocument("u1", doc.id as string, "full-dissertation")).rejects.toMatchObject({ reason: "NEED_UPGRADE" });
    await expect(reserveFullDocument("u1", "nope", "full-project")).rejects.toBeInstanceOf(FullDocumentBillingError);
    const done = addDoc({ status: "cancelled" });
    await expect(reserveFullDocument("u1", done.id as string, "full-project")).rejects.toMatchObject({ code: "FINISHED" });
  });
});

describe("chargeSegment", () => {
  it("charges the monthly pool only, bypassing the daily cap, and records the transaction", async () => {
    setUser("student", { dailyBalance: 5, spentToday: 75 });
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-project");
    const segment = addSegment(doc.id as string);
    const result = await chargeSegment("u1", doc.id as string, segment.id as string, 60);
    expect(result).toMatchObject({ charged: 60, alreadyCharged: false });
    expect(store.wallet).toMatchObject({ dailyBalance: 5, spentToday: 75, monthBalance: 440, spentMonth: 60 });
    expect(doc.coinsCharged).toBe(60);
    expect(segment.coins).toBe(60);
    expect(store.transactions.at(-1)).toMatchObject({
      userId: "u1",
      action: "full-project",
      coins: -60,
      generationId: segment.generationId,
      note: segmentChargeNote(doc.id as string, segment.id as string),
      balanceAfter: { daily: 5, month: 440, free: 0 },
    });
    expect(result.wallet.month).toMatchObject({ remaining: 440 });
  });

  it("is idempotent per segment", async () => {
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-project");
    const segment = addSegment(doc.id as string);
    await chargeSegment("u1", doc.id as string, segment.id as string, 30);
    expect(await chargeSegment("u1", doc.id as string, segment.id as string, 30)).toMatchObject({ charged: 0, alreadyCharged: true });
    expect(store.wallet!.monthBalance).toBe(470);
    expect(store.transactions.filter((t) => (t.coins as number) < 0)).toHaveLength(1);
  });

  it("never charges more than the document still holds", async () => {
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-proposal");
    const a = addSegment(doc.id as string);
    const b = addSegment(doc.id as string);
    await chargeSegment("u1", doc.id as string, a.id as string, 80);
    expect(await chargeSegment("u1", doc.id as string, b.id as string, 80)).toMatchObject({ charged: 10 });
    expect(doc.coinsCharged).toBe(90);
    const c = addSegment(doc.id as string);
    expect(await chargeSegment("u1", doc.id as string, c.id as string, 5)).toMatchObject({ charged: 0 });
  });

  it("lets the monthly pool go negative within the bounded rule, so a segment is never cut off", async () => {
    const doc = addDoc({ coinsReserved: 180 });
    setUser("student", { monthBalance: 20 });
    const segment = addSegment(doc.id as string);
    expect(await chargeSegment("u1", doc.id as string, segment.id as string, 50)).toMatchObject({ charged: 50 });
    expect(store.wallet!.monthBalance).toBe(-30);
  });

  it("charges nothing for a missing segment or another user's document", async () => {
    const doc = addDoc({ userId: "u2", coinsReserved: 100 });
    await expect(chargeSegment("u1", doc.id as string, "s1", 10)).rejects.toBeInstanceOf(FullDocumentBillingError);
    const mine = addDoc({ coinsReserved: 100 });
    await expect(chargeSegment("u1", mine.id as string, "missing", 10)).rejects.toBeInstanceOf(FullDocumentBillingError);
    expect(store.transactions).toEqual([]);
  });
});

describe("releaseFullDocument", () => {
  it("releases the unused hold, so the pool is free again", async () => {
    setUser("student", { monthBalance: 300 });
    const doc = addDoc();
    await reserveFullDocument("u1", doc.id as string, "full-project");
    const segment = addSegment(doc.id as string);
    await chargeSegment("u1", doc.id as string, segment.id as string, 50);
    expect((await canStartFullDocument("u1", "undergraduate-project")).ok).toBe(false);
    expect(await releaseFullDocument(doc.id as string)).toEqual({ released: 130 });
    expect(doc).toMatchObject({ coinsReserved: 50, coinsCharged: 50 });
    expect(store.wallet!.monthBalance).toBe(250);
    expect(await canStartFullDocument("u1", "undergraduate-project")).toMatchObject({ ok: true });
    expect(await releaseFullDocument(doc.id as string)).toEqual({ released: 0 });
  });

  it("stops holding coins once the document is finished, even before release", async () => {
    setUser("student", { monthBalance: 200 });
    addDoc({ status: "failed", coinsReserved: 180, coinsCharged: 20 });
    expect((await canStartFullDocument("u1", "undergraduate-project")).ok).toBe(true);
  });
});

describe("Free-plan previews", () => {
  it("holds only the preview share on Free and the whole price on paid plans", async () => {
    setUser("free");
    const doc = addDoc();
    expect(await reserveFullDocument("u1", doc.id as string, "full-project", { previewOf: () => 46 })).toMatchObject({ price: 46, preview: true });
    expect(doc.coinsReserved).toBe(46);
    setUser("student");
    const paid = addDoc();
    expect(await reserveFullDocument("u1", paid.id as string, "full-project", { previewOf: () => 46 })).toMatchObject({ price: 180, preview: false });
  });

  it("continues a preview only once the plan has full documents, holding what is still owed", async () => {
    setUser("free");
    const doc = addDoc({ status: "preview", coinsReserved: 46, coinsCharged: 46 });
    await expect(reholdFullDocument("u1", doc.id as string, 180, { from: "preview" })).rejects.toMatchObject({ reason: "NEED_UPGRADE" });
    expect(doc.status).toBe("preview");

    setUser("student", { monthBalance: 100 });
    await expect(reholdFullDocument("u1", doc.id as string, 180, { from: "preview" })).rejects.toMatchObject({ reason: "POOL_EMPTY" });

    setUser("student");
    let held = false;
    expect(await reholdFullDocument("u1", doc.id as string, 180, { from: "preview", onHeld: async () => void (held = true) })).toMatchObject({ price: 134 });
    expect(held).toBe(true);
    expect(doc).toMatchObject({ status: "running", coinsReserved: 180, coinsCharged: 46 });
    // A finished or running document is not a preview.
    await expect(reholdFullDocument("u1", doc.id as string, 180, { from: "preview" })).rejects.toMatchObject({ code: "FINISHED" });
  });

  it("prices the default preview from the work type's template, about a quarter of a project", async () => {
    const price = defaultPreviewPricer("full-project", "undergraduate-project")(180);
    expect(price).toBeGreaterThanOrEqual(30);
    expect(price).toBeLessThanOrEqual(60);
    expect(defaultPreviewPricer("full-paper", "seminar-paper")(70)).toBeLessThan(70);
  });
});

describe("pool-only rules", () => {
  const student = PLAN_DEFAULTS.student as PlanLimits;
  const wallet: WalletState = {
    plan: "student",
    dailyBalance: 80,
    monthBalance: 500,
    freeBalance: 0,
    spentToday: 0,
    spentMonth: 0,
    spentTotal: 0,
    lastDailyRefillAt: null,
    monthResetAt: null,
    freeGranted: false,
    lastWeeklyTopUpAt: null,
  };
  const verified = { emailVerified: true, planStatus: "active", freeDocumentType: null };

  it("subtracts full-document holds from the pool but not from the daily cap", () => {
    expect(evaluateAction({ action: "qa", cost: 5, plan: student, wallet, user: verified, reservedPool: 496 })).toMatchObject({ ok: false, reason: "POOL_EMPTY" });
    expect(evaluateAction({ action: "qa", cost: 80, plan: student, wallet, user: verified, reservedPool: 400 })).toMatchObject({ ok: true });
    expect(evaluateAction({ action: "full-project", cost: 180, plan: student, wallet, user: verified })).toMatchObject({ ok: false, reason: "DAILY_LIMIT" });
    expect(evaluateAction({ action: "full-project", cost: 180, plan: student, wallet, user: verified, ignoreDailyCap: true })).toMatchObject({ ok: true });
  });

  it("charges the pool only, with the bounded negative", () => {
    expect(applyPoolCharge(wallet, student, 120)).toMatchObject({ dailyBalance: 80, spentToday: 0, monthBalance: 380, spentMonth: 120, spentTotal: 120 });
    expect(applyPoolCharge({ ...wallet, monthBalance: 10 }, student, 30).monthBalance).toBe(-20);
    const free = PLAN_DEFAULTS.free as PlanLimits;
    expect(applyPoolCharge({ ...wallet, freeBalance: 60 }, free, 25).freeBalance).toBe(35);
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
    const shares = segmentShares("full-project", project);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(180);
    const [prelims, ch1, ch2, ch3, ch4, ch5, abstract, consistency] = shares;
    expect(prelims).toBeCloseTo(180 * 0.04, -0.5);
    expect(abstract).toBeCloseTo(180 * 0.03, -0.5);
    expect(consistency).toBeCloseTo(180 * 0.05, -0.5);
    expect([ch3, ch4].every((s) => Math.abs(s - 180 * 0.06) <= 1)).toBe(true);
    expect(ch2).toBeGreaterThan(ch1);
    expect(ch1).toBeGreaterThan(ch5);
    // Chapters share the remaining 76 % by midpoint (2500 : 4250 : 2000).
    expect(ch2 / ch1).toBeCloseTo(4250 / 2500, 1);
  });

  it("sums exactly for every price and plan shape", () => {
    for (const price of [0, 1, 7, 70, 89, 90, 120, 351, 500, 1001]) {
      for (const segments of [project, project.slice(1, 3), [{ key: "consistency", kind: "check" as const }], [{ key: "ch3", kind: "fit_upload" as const }, { key: "abstract", kind: "write" as const }]]) {
        const shares = segmentShares("full-thesis", segments, price);
        expect(shares).toHaveLength(segments.length);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(price);
        expect(shares.every((s) => Number.isInteger(s) && s >= 0)).toBe(true);
      }
    }
    expect(segmentShares("full-paper", [])).toEqual([]);
  });

  it("uses the reserved price when given", () => {
    expect(segmentShares("full-paper", project, 77).reduce((a, b) => a + b, 0)).toBe(77);
  });
});
