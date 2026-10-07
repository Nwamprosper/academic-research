/** Group risk scoring for the Watchtower: which groups to watch and which to hold for review. */

export type RiskSeat = {
  id: string;
  deviceId: string | null;
  ipHash: string | null;
  payerFingerprint: string | null;
  paidAt: Date | null;
  userCreatedAt: Date;
};

export type RiskRules = { groupRiskMedium: number; groupRiskHigh: number; groupSharedDeviceHold: number };

export type RiskReason = "shared_card" | "shared_device" | "shared_network" | "new_accounts" | "fast_fill";

export type GroupRisk = { score: number; level: "low" | "medium" | "high"; reasons: RiskReason[]; hold: boolean };

const DAY_MS = 24 * 60 * 60 * 1000;
const FAST_FILL_MS = 15 * 60 * 1000;
/** Seats on one network before it counts (students often share campus Wi-Fi). */
const NETWORK_FROM = 3;

function counts(values: (string | null)[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return m;
}

/**
 * Points: a card paying for several seats (4 per extra seat), one device behind several seats (3 per
 * extra), three or more seats on one network (1 per seat from the third), accounts opened within a day of
 * paying (1 each when two or more), and a group filled within 15 minutes (2). A group is held when the score
 * reaches the high mark, a card is shared, or enough seats share one device.
 */
export function groupRisk(seats: RiskSeat[], rules: RiskRules): GroupRisk {
  const paid = seats.filter((s) => s.paidAt);
  const reasons = new Set<RiskReason>();
  let score = 0;

  const cards = counts(paid.map((s) => s.payerFingerprint));
  let cardShared = false;
  for (const n of cards.values()) {
    if (n > 1) {
      score += 4 * (n - 1);
      cardShared = true;
      reasons.add("shared_card");
    }
  }

  const devices = counts(paid.map((s) => s.deviceId));
  let maxDevice = 0;
  for (const n of devices.values()) {
    maxDevice = Math.max(maxDevice, n);
    if (n > 1) {
      score += 3 * (n - 1);
      reasons.add("shared_device");
    }
  }

  for (const n of counts(paid.map((s) => s.ipHash)).values()) {
    if (n >= NETWORK_FROM) {
      score += n - NETWORK_FROM + 1;
      reasons.add("shared_network");
    }
  }

  const fresh = paid.filter((s) => s.paidAt!.getTime() - s.userCreatedAt.getTime() < DAY_MS).length;
  if (fresh >= 2) {
    score += fresh;
    reasons.add("new_accounts");
  }

  if (paid.length >= 3) {
    const times = paid.map((s) => s.paidAt!.getTime()).sort((a, b) => a - b);
    if (times[times.length - 1] - times[0] < FAST_FILL_MS) {
      score += 2;
      reasons.add("fast_fill");
    }
  }

  const level = score >= rules.groupRiskHigh ? "high" : score >= rules.groupRiskMedium ? "medium" : "low";
  const hold = level === "high" || cardShared || maxDevice >= rules.groupSharedDeviceHold;
  return { score, level, reasons: [...reasons], hold };
}
