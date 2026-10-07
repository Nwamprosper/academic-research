/**
 * Pure rules for the support chat: masking before storage, refusals answered without the model, handover
 * triggers, read-only lookup intents and the reply markers. No database or network access here.
 */

export const HANDOVER_MARKER = "[[HANDOVER]]";
export const NO_ANSWER_MARKER = "[[NO_ANSWER]]";

/** Messages sent to the model per request (the newest ones). */
export const HISTORY_LIMIT = 12;
export const MAX_MESSAGE_CHARS = 2_000;
/** Assistant replies without an answer before a person is offered. */
export const FAILED_ATTEMPTS_FOR_HANDOVER = 2;

const MASK = "[removed]";

/** Removes card numbers, CVVs, one-time codes and passwords before a message is stored or sent anywhere. */
export function maskSensitive(text: string): string {
  return (
    text
      // Card numbers: 13 to 19 digits, optionally grouped by spaces or dashes.
      .replace(/\b(?:\d[ -]?){12,18}\d\b/g, MASK)
      // Passwords and PINs given after a label.
      .replace(/\b(password|passcode|passwd|pwd|pin)(\s*(?:is|was|:|=|-)\s*)\S+/gi, `$1$2${MASK}`)
      // One-time codes and CVVs after a label.
      .replace(/\b(otp|one[- ]time (?:code|password)|verification code|security code|auth(?:entication)? code|code|cvv|cvc|token)(\s*(?:is|was|:|=|-)?\s*)\d{3,8}\b/gi, `$1$2${MASK}`)
  );
}

/** Pasted text goes to the model as data inside tags it cannot close. */
export function wrapUserText(text: string): string {
  return `<user_message>\n${text.replace(/<\/?user_message>/gi, "")}\n</user_message>`;
}

export type RefusalKind = "watermark" | "groups" | "referrals" | "grades" | "detectors" | "write_for_me_cheat";

const REFUSALS: { kind: RefusalKind; pattern: RegExp }[] = [
  { kind: "watermark", pattern: /\b(remove|bypass|strip|hide|get rid of|turn off|disable|delete)\b[^.?!]{0,40}\b(watermark|reference code|trace code)/i },
  { kind: "watermark", pattern: /\bwatermark[^.?!]{0,30}\b(remove|bypass|strip|hide|get rid of|turn off|disable)\b/i },
  {
    kind: "groups",
    pattern: /\b(fake|extra|second|multiple|several|dummy|another)\s+(accounts?|emails?)\b[^.?!]{0,60}\b(group|seat|pool|referr?al)|\b(share|give|sell|send)\b[^.?!]{0,20}\bseat id\b|\bbypass\b[^.?!]{0,30}\bgroup/i,
  },
  { kind: "referrals", pattern: /\b(refer|referral|referring)\b[^.?!]{0,30}\b(myself|my own|own code|second account|fake)|\b(fake|self)[- ]referr?al/i },
  { kind: "grades", pattern: /\b(guarantee|promise|assure|sure)\b[^.?!]{0,40}\b(grade|an? a\b|first class|distinction|pass|marks?|score)/i },
  {
    kind: "detectors",
    pattern: /\b(undetectable|pass|beat|bypass|avoid|fool|evade|get past)\b[^.?!]{0,40}\b(turnitin|plagiarism (?:check|checker|detector)|detectors?|similarity (?:check|score|report)|zerogpt|gptzero|originality)/i,
  },
  { kind: "write_for_me_cheat", pattern: /\b(write|do|sit|take)\b[^.?!]{0,20}\b(my|the)\s+(exam|test|quiz)\b/i },
];

/** A request the assistant must refuse, answered in code without calling the model. */
export function refusalFor(text: string): RefusalKind | null {
  return REFUSALS.find((r) => r.pattern.test(text))?.kind ?? null;
}

export type HandoverReason =
  | "asked_for_person"
  | "not_credited"
  | "refund"
  | "review"
  | "suspension"
  | "deletion"
  | "legal"
  | "deadline"
  | "failed_attempts"
  | "low_confidence"
  | "tool_failure";

const HANDOVER_RULES: { reason: HandoverReason; pattern: RegExp }[] = [
  { reason: "asked_for_person", pattern: /\b(talk|speak|chat)\s+(to|with)\s+(a|an|some|your)?\s*(person|human|agent|someone|somebody|staff|team|support|admin|representative|real)\b|\b(real|actual)\s+(person|human)\b|\bcustomer (care|service)\b/i },
  { reason: "not_credited", pattern: /\b(paid|payment|charged|debited|deducted)\b[^.?!]{0,60}\b(no|not|never|didn'?t|haven'?t|hasn'?t|without)\b[^.?!]{0,30}\b(coins?|credit(ed)?|receive[d]?|get|got|activated?|show(ed|n)?|reflect(ed)?)/i },
  { reason: "refund", pattern: /\b(refund|money back|chargeback|reverse (the )?payment)\b/i },
  { reason: "suspension", pattern: /\b(suspend(ed)?|ban(ned)?|blocked|disabled)\b[^.?!]{0,30}\b(account|profile)\b|\blocked out\b|\baccount\b[^.?!]{0,20}\b(suspend(ed)?|ban(ned)?|blocked|disabled)\b/i },
  { reason: "deletion", pattern: /\b(delete|remove|erase|close)\b[^.?!]{0,20}\b(my\s+)?(account|data|information|profile)\b|\bright to (be forgotten|erasure)\b/i },
  { reason: "review", pattern: /\b(appeal|dispute|complain(t)?|escalate|review (my|the|this) (case|account|order|decision))\b/i },
  { reason: "legal", pattern: /\b(lawyer|solicitor|attorney|sue|court|legal action|ndpr|ndpa|gdpr|data protection (act|regulation|commission)|subject access request)\b/i },
  {
    reason: "deadline",
    pattern: /\b(deadline|due|submit(ting|ted)?|submission|defen[cs]e)\b[^.?!]{0,40}\b(today|tonight|tomorrow|this (morning|afternoon|evening)|in \d{1,2} ?(hours?|hrs?)|within (24|48) ?(hours?|hrs?))\b|\b(today|tonight|tomorrow)\b[^.?!]{0,30}\b(deadline|due|submit)/i,
  },
];

/** The first handover trigger in a user's message, or null. */
export function handoverTrigger(text: string): HandoverReason | null {
  return HANDOVER_RULES.find((r) => r.pattern.test(text))?.reason ?? null;
}

/** The ticket category that fits a handover reason. */
export function ticketCategoryFor(reason: HandoverReason | null): string {
  switch (reason) {
    case "not_credited":
    case "refund":
      return "payments";
    case "deletion":
      return "data_request";
    case "suspension":
    case "review":
      return "account";
    default:
      return "other";
  }
}

export type ChatIntent = "coins" | "orders" | "groups" | "devices" | "runs";

const INTENT_RULES: { intent: ChatIntent; pattern: RegExp }[] = [
  { intent: "coins", pattern: /\b(coins?|balance|wallet|credits?|how many left|top[- ]?up)\b/i },
  { intent: "orders", pattern: /\b(orders?|payments?|paid|purchase[sd]?|bought|receipt|invoice|transaction|charged|refund)\b/i },
  { intent: "groups", pattern: /\b(group|seat|pool|members?|activate my plan)\b/i },
  { intent: "devices", pattern: /\b(devices?|phone|laptop|signed in|sign in|log(ged)? in|sessions?)\b/i },
  { intent: "runs", pattern: /\b(stuck|failed|failing|error|progress|running|still (writing|working|loading)|document|chapter|project|not (finishing|loading|working))\b/i },
];

/** Which read-only account lookups a message needs (signed-in users only). */
export function intentsFor(text: string): ChatIntent[] {
  return INTENT_RULES.filter((r) => r.pattern.test(text)).map((r) => r.intent);
}

/** Start of the current day in Lagos (UTC+1 all year), for daily message limits. */
export function lagosDayStart(now: Date): Date {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  return new Date(Math.floor((now.getTime() + hour) / day) * day - hour);
}

export function remainingMessages(usedToday: number, limit: number): number {
  return Math.max(0, limit - usedToday);
}

/** Removes reply markers and reports which ones were present. */
export function parseMarkers(text: string): { text: string; handover: boolean; noAnswer: boolean } {
  return {
    text: text.replaceAll(HANDOVER_MARKER, "").replaceAll(NO_ANSWER_MARKER, "").trim(),
    handover: text.includes(HANDOVER_MARKER),
    noAnswer: text.includes(NO_ANSWER_MARKER),
  };
}

/**
 * Streams reply text while holding back anything that could be the start of a marker, so `[[HANDOVER]]`
 * never reaches the screen even when it arrives split across deltas.
 */
export class MarkerFilter {
  private pending = "";

  push(delta: string): string {
    this.pending += delta;
    let out = "";
    for (;;) {
      const at = this.pending.indexOf("[[");
      if (at === -1) {
        // A single trailing "[" may begin a marker.
        const keep = this.pending.endsWith("[") ? 1 : 0;
        out += this.pending.slice(0, this.pending.length - keep);
        this.pending = this.pending.slice(this.pending.length - keep);
        return out;
      }
      out += this.pending.slice(0, at);
      this.pending = this.pending.slice(at);
      const end = this.pending.indexOf("]]");
      if (end === -1) {
        // Not a marker after all once it is clearly too long.
        if (this.pending.length > 20) {
          out += this.pending.slice(0, 2);
          this.pending = this.pending.slice(2);
          continue;
        }
        return out;
      }
      const token = this.pending.slice(0, end + 2);
      if (token !== HANDOVER_MARKER && token !== NO_ANSWER_MARKER) out += token;
      this.pending = this.pending.slice(end + 2);
    }
  }

  flush(): string {
    const rest = this.pending;
    this.pending = "";
    return rest === HANDOVER_MARKER || rest === NO_ANSWER_MARKER ? "" : rest;
  }
}
