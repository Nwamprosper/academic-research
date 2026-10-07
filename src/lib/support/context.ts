/** The context pack attached to a ticket: what support needs to know about the account at a glance. */

export type ContextPack = {
  plan: string;
  coins: number;
  lastActions: { action: string; reason: string; coins: number; at: string }[];
  lastError: { task: string; error: string; at: string } | null;
  groups: { code: string; status: string; seatStatus: string; paidCount: number; flagged: boolean }[];
  orders: { id: string; kind: string; status: string; amount: string; at: string }[];
  devices: number;
};

/** Plain-text summary for the ticket's first internal note and the chat handover. Never includes a Seat ID. */
export function contextSummary(pack: ContextPack | null): string {
  if (!pack) return "Signed-out visitor; no account context.";
  const lines = [`Plan: ${pack.plan}. Coins: ${pack.coins.toLocaleString("en-GB")}. Devices: ${pack.devices}.`];
  if (pack.lastActions.length) lines.push(`Last actions: ${pack.lastActions.map((a) => `${a.action} (${a.coins > 0 ? "+" : ""}${a.coins})`).join(", ")}.`);
  if (pack.lastError) lines.push(`Last error: ${pack.lastError.task}: ${pack.lastError.error.slice(0, 160)}`);
  if (pack.groups.length) lines.push(`Groups: ${pack.groups.map((g) => `${g.code} ${g.status}${g.flagged ? " (held)" : ""}, seat ${g.seatStatus}, ${g.paidCount} paid`).join("; ")}.`);
  if (pack.orders.length) lines.push(`Recent orders: ${pack.orders.map((o) => `${o.kind} ${o.amount} ${o.status}`).join("; ")}.`);
  return lines.join("\n");
}
