import { describe, expect, it } from "vitest";
import { PRICING_DEFAULTS } from "@/lib/billing/defaults";
import { acceptsSeats, canActivate, canCreateGroup, distinctPayers, groupPhase, newGroupCode, newSeatId, normaliseSeatId, seatEntryLockedUntil, seatFlags, type PayerSeat } from "../rules";

const seat = (id: string, over: Partial<PayerSeat> = {}): PayerSeat => ({ id, email: `${id}@x.ng`, phone: `+23480000000${id.length}${id}`, payerFingerprint: `card-${id}`, ...over });

describe("codes", () => {
  it("builds group codes and seat ids without look-alike characters", () => {
    expect(newGroupCode(() => 0)).toBe("G-AAAAAA");
    expect(newGroupCode()).toMatch(/^G-[A-HJ-NP-Z2-9]{6}$/);
    expect(newSeatId()).toMatch(/^SEAT-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });

  it("normalises typed seat ids", () => {
    expect(normaliseSeatId(" seat-4kq9 zp2m ")).toBe("SEAT-4KQ9-ZP2M");
    expect(normaliseSeatId("4KQ9ZP2M")).toBe("SEAT-4KQ9-ZP2M");
    expect(normaliseSeatId("short")).toBe("SHORT");
  });
});

describe("distinctPayers", () => {
  it("counts people, not seats: a shared email, phone or card joins seats", () => {
    expect(distinctPayers([seat("a"), seat("b"), seat("c")])).toBe(3);
    expect(distinctPayers([seat("a"), seat("b", { email: "A@x.ng" }), seat("c")])).toBe(2);
    expect(distinctPayers([seat("a"), seat("b", { payerFingerprint: "card-a" }), seat("c")])).toBe(2);
    // a~b by phone and b~c by card: one person.
    expect(distinctPayers([seat("a"), seat("b", { phone: seat("a").phone }), seat("c", { payerFingerprint: "card-b" })])).toBe(1);
    expect(distinctPayers([seat("a", { email: null, phone: null, payerFingerprint: null }), seat("b", { email: null, phone: null, payerFingerprint: null })])).toBe(2);
  });
});

describe("seatFlags", () => {
  it("flags shared devices and cards, and a network only from three seats", () => {
    const flags = seatFlags([seat("a", { deviceId: "d1", ipHash: "n1" }), seat("b", { deviceId: "d1", ipHash: "n1" }), seat("c", { ipHash: "n2", payerFingerprint: "card-a" })]);
    expect(flags.get("a")).toEqual(["shared_device", "shared_card"]);
    expect(flags.get("b")).toEqual(["shared_device"]);
    expect(flags.get("c")).toEqual(["shared_card"]);
    const campus = seatFlags([seat("a", { ipHash: "n" }), seat("b", { ipHash: "n" }), seat("c", { ipHash: "n" })]);
    expect(campus.get("a")).toEqual(["shared_network"]);
  });
});

describe("limits and phases", () => {
  it("allows one open group and three a week", () => {
    expect(canCreateGroup(0, 0, PRICING_DEFAULTS)).toBe("ok");
    expect(canCreateGroup(1, 1, PRICING_DEFAULTS)).toBe("open_limit");
    expect(canCreateGroup(0, 3, PRICING_DEFAULTS)).toBe("weekly_limit");
  });

  it("locks seat entry for 30 minutes after 5 wrong attempts", () => {
    const now = new Date("2026-10-06T12:00:00Z");
    const ago = (min: number) => new Date(now.getTime() - min * 60_000);
    expect(seatEntryLockedUntil([ago(1), ago(2), ago(3), ago(4)], now, 5, 30)).toBeNull();
    expect(seatEntryLockedUntil([ago(1), ago(2), ago(3), ago(4), ago(5)], now, 5, 30)?.toISOString()).toBe(new Date(ago(5).getTime() + 30 * 60_000).toISOString());
    expect(seatEntryLockedUntil([ago(31), ago(32), ago(33), ago(34), ago(35)], now, 5, 30)).toBeNull();
  });

  it("moves through open, ready, full, closed and expired", () => {
    const now = new Date("2026-10-06T12:00:00Z");
    const later = new Date("2026-10-07T12:00:00Z");
    const earlier = new Date("2026-10-05T12:00:00Z");
    const phase = (paidCount: number, expiresAt: Date, status = "open") => groupPhase({ paidCount, expiresAt, status }, PRICING_DEFAULTS, now);
    expect(phase(2, later)).toBe("open");
    expect(phase(3, later)).toBe("ready");
    expect(phase(10, later)).toBe("full");
    expect(phase(4, earlier)).toBe("closed");
    expect(phase(2, earlier)).toBe("expired");
    expect(phase(2, later, "expired")).toBe("expired");
  });

  it("activates seats only from the minimum and not while flagged; sells seats only while open", () => {
    expect(canActivate("open", false)).toBe(false);
    expect(canActivate("ready", false)).toBe(true);
    expect(canActivate("closed", false)).toBe(true);
    expect(canActivate("ready", true)).toBe(false);
    expect(canActivate("expired", false)).toBe(false);
    expect(acceptsSeats("ready")).toBe(true);
    expect(acceptsSeats("full")).toBe(false);
    expect(acceptsSeats("expired")).toBe(false);
  });
});
