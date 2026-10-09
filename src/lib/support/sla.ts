/** Support response targets: payment tickets within `supportSlaPaymentHours`, others within `supportSlaOtherHours`. */

export const TICKET_CATEGORIES = ["payments", "coins", "groups", "writing", "corrections", "account", "data_request", "feedback", "accuracy", "other"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_STATUSES = ["new", "in_progress", "waiting", "resolved"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export type SlaRules = { supportSlaPaymentHours: number; supportSlaOtherHours: number };

export function slaHours(category: string, rules: SlaRules): number {
  return category === "payments" ? rules.supportSlaPaymentHours : rules.supportSlaOtherHours;
}

/** When the first reply is due. */
export function firstReplyDue(ticket: { category: string; createdAt: Date }, rules: SlaRules): Date {
  return new Date(ticket.createdAt.getTime() + slaHours(ticket.category, rules) * 3_600_000);
}

/** Overdue: no reply yet, still open, and past the target. */
export function isOverdue(ticket: { category: string; createdAt: Date; firstResponseAt: Date | null; status: string }, rules: SlaRules, now: Date): boolean {
  if (ticket.firstResponseAt || ticket.status === "resolved" || ticket.status === "waiting") return false;
  return firstReplyDue(ticket, rules).getTime() < now.getTime();
}

export function isCategory(value: string): value is TicketCategory {
  return (TICKET_CATEGORIES as readonly string[]).includes(value);
}

export function isStatus(value: string): value is TicketStatus {
  return (TICKET_STATUSES as readonly string[]).includes(value);
}
