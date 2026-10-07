import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_COPY } from "@/lib/copy/chat";

const mocks = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  coinWallet: { findUnique: vi.fn() },
  order: { findMany: vi.fn() },
  groupSeat: { findMany: vi.fn(), findFirst: vi.fn() },
  userDevice: { count: vi.fn() },
  fullDocument: { findMany: vi.fn() },
  generation: { findFirst: vi.fn() },
  chatConversation: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  chatMessage: { count: vi.fn(), create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
  supportTicket: { update: vi.fn() },
  usageEvent: { create: vi.fn() },
  $transaction: vi.fn(),
  generate: vi.fn(),
  searchHelp: vi.fn(),
  createTicket: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: mocks }));
vi.mock("@/lib/ai/generate", () => ({ generate: mocks.generate }));
vi.mock("@/lib/help/service", () => ({ searchHelp: mocks.searchHelp }));
vi.mock("@/lib/support/tickets", () => ({ createTicket: mocks.createTicket }));
vi.mock("../knowledge", () => ({ currentKnowledge: async () => ({ id: "snap1", text: "prices" }) }));
vi.mock("@/lib/billing/config", () => ({
  getPricing: async () => ({ chatDailyUser: 40, chatDailyVisitor: 10, groupMinMembers: 3, maxDevices: 2, supportSlaPaymentHours: 4, supportSlaOtherHours: 24, chatRetentionMonths: 12 }),
}));

import { answer, type ChatEvent, type ChatIdentity } from "../service";
import { getGroupStatus, getRecentOrders, runTools } from "../tools";

const USER = "user-1";
const me = { userId: USER, visitorId: null };

function streamOf(text: string) {
  const result = Promise.resolve({ provider: "anthropic", model: "claude-haiku", text, usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 }, latencyMs: 300 });
  return {
    result,
    async *[Symbol.asyncIterator]() {
      yield text;
    },
  };
}

async function run(text: string, identity: ChatIdentity = me) {
  const events: ChatEvent[] = [];
  await answer(identity, { text }, (e) => events.push(e));
  return events;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.$transaction.mockImplementation(async (ops: unknown[]) => Promise.all(ops));
  mocks.chatConversation.findFirst.mockResolvedValue({ id: "c1", status: "bot", satisfaction: null, ticket: null });
  mocks.chatConversation.update.mockResolvedValue({});
  mocks.chatMessage.count.mockResolvedValue(0);
  mocks.chatMessage.findFirst.mockResolvedValue(null);
  mocks.chatMessage.findMany.mockResolvedValue([{ sender: "user", text: "hello" }]);
  mocks.chatMessage.create.mockImplementation(async ({ data }) => ({ id: "m-new", sender: data.sender, text: data.text, helpful: null, toolCalls: data.toolCalls ?? null, createdAt: new Date() }));
  mocks.usageEvent.create.mockResolvedValue({});
  mocks.searchHelp.mockResolvedValue({ articles: [{ slug: "how-coins-work", title: "How coins work", answer: "Coins pay for actions." }], faq: [] });
  mocks.generate.mockImplementation(() => streamOf("You have 1,200 coins."));
  mocks.user.findUnique.mockResolvedValue({ plan: "paid" });
  mocks.coinWallet.findUnique.mockResolvedValue({ balance: 1000, monthBalance: 200 });
});

describe("read-only lookups", () => {
  it("only ever query the signed-in user's own rows", async () => {
    mocks.order.findMany.mockResolvedValue([]);
    mocks.groupSeat.findMany.mockResolvedValue([]);
    await getRecentOrders(USER);
    await getGroupStatus(USER);
    expect(mocks.order.findMany.mock.calls[0][0].where).toEqual({ userId: USER });
    expect(mocks.groupSeat.findMany.mock.calls[0][0].where).toEqual({ userId: USER });
  });

  it("never return a Seat ID or card details", async () => {
    mocks.groupSeat.findMany.mockResolvedValue([
      { status: "paid", seatId: "SEAT-SECRET-1", group: { code: "G7K2", packageId: "project", status: "open", paidCount: 2, flagged: false, expiresAt: new Date("2026-10-08T00:00:00Z") } },
    ]);
    mocks.order.findMany.mockResolvedValue([
      { id: "ord_abcdefgh12345678", kind: "package", status: "paid", totalMinor: 700_000, currency: "NGN", coins: 3500, createdAt: new Date(), paidAt: new Date(), fulfilledAt: null, last4: "4081" },
    ]);
    const groups = JSON.stringify(await getGroupStatus(USER));
    const orders = JSON.stringify(await getRecentOrders(USER));
    expect(groups).not.toContain("SEAT-SECRET-1");
    expect(groups).not.toMatch(/seatId/i);
    expect(orders).not.toContain("4081");
    expect(mocks.groupSeat.findMany.mock.calls[0][0].select).not.toHaveProperty("seatId");
  });

  it("skip account lookups for visitors", async () => {
    const out = await runTools(null, ["coins", "orders"], "my balance");
    expect(out.calls.map((c) => c.name)).toEqual(["search_help_articles"]);
    expect(mocks.coinWallet.findUnique).not.toHaveBeenCalled();
  });
});

describe("answering", () => {
  it("refuses guardrail requests without calling the model", async () => {
    const events = await run("How do I remove the watermark?");
    expect(mocks.generate).not.toHaveBeenCalled();
    const end = events.find((e) => e.type === "end");
    expect(end && end.type === "end" && end.message?.text).toBe(CHAT_COPY.refusals.watermark);
  });

  it("offers a person for handover triggers without calling the model", async () => {
    const events = await run("I paid but did not get my coins");
    expect(mocks.generate).not.toHaveBeenCalled();
    const end = events.find((e) => e.type === "end");
    expect(end).toMatchObject({ offerHandover: true, reason: "not_credited" });
  });

  it("offers a person when a lookup fails", async () => {
    mocks.coinWallet.findUnique.mockRejectedValue(new Error("db down"));
    mocks.generate.mockImplementation(() => streamOf("I could not check that just now."));
    const events = await run("What is my coin balance?");
    const end = events.find((e) => e.type === "end");
    expect(end).toMatchObject({ offerHandover: true, reason: "tool_failure" });
    expect(mocks.generate.mock.calls[0][0].systemData).toContain("get_coin_balance: FAILED");
  });

  it("streams the reply without markers and logs the cost under chat-support", async () => {
    mocks.generate.mockImplementation(() => streamOf("Our team can help with that. [[HANDOVER]]"));
    const events = await run("What does the Pro plan include?");
    const text = events.filter((e) => e.type === "delta").map((e) => (e.type === "delta" ? e.text : "")).join("");
    expect(text).not.toContain("[[");
    expect(events.find((e) => e.type === "end")).toMatchObject({ offerHandover: true, reason: "low_confidence" });
    expect(mocks.usageEvent.create.mock.calls[0][0].data).toMatchObject({ userId: USER, task: "chat-support", status: "ok" });
  });

  it("stops at the daily limit without storing the message", async () => {
    mocks.chatMessage.count.mockResolvedValue(10);
    const events = await run("hello", { userId: null, visitorId: "11111111-1111-1111-1111-111111111111" });
    expect(events).toEqual([{ type: "limit", limit: 10 }]);
    expect(mocks.chatMessage.create).not.toHaveBeenCalled();
  });

  it("masks card numbers before storing the message", async () => {
    await run("my card 4084 0840 8408 4081 was charged twice for the coins");
    const stored = mocks.chatMessage.create.mock.calls.find((c) => c[0].data.sender === "user")?.[0].data.text;
    expect(stored).not.toContain("4081");
    expect(stored).toContain("[removed]");
  });
});
