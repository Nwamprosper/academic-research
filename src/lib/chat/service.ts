import "server-only";
import { generate } from "@/lib/ai/generate";
import { TASK_ROUTES } from "@/lib/ai/models";
import type { GenerateResult, ChatMessage as ModelMessage } from "@/lib/ai/types";
import { getPricing } from "@/lib/billing/config";
import { estimateCostUsd, roundUsd } from "@/lib/billing/cost";
import { CHAT_COPY } from "@/lib/copy/chat";
import { db } from "@/lib/db";
import { createTicket } from "@/lib/support/tickets";
import {
  FAILED_ATTEMPTS_FOR_HANDOVER,
  handoverTrigger,
  HISTORY_LIMIT,
  intentsFor,
  lagosDayStart,
  MarkerFilter,
  maskSensitive,
  MAX_MESSAGE_CHARS,
  parseMarkers,
  refusalFor,
  remainingMessages,
  ticketCategoryFor,
  wrapUserText,
  type HandoverReason,
} from "./guard";
import { currentKnowledge } from "./knowledge";
import { CHAT_PROMPT_VERSION, CHAT_SYSTEM, chatSystemData } from "./prompt";
import { runTools, toolDataBlock, type ArticleCard } from "./tools";

const C = CHAT_COPY;
export const CHAT_TASK = "chat-support" as const;

export type ChatIdentity = { userId: string | null; visitorId: string | null };

export type ChatMessageView = {
  id: string;
  sender: "user" | "assistant" | "agent";
  text: string;
  helpful: boolean | null;
  articles?: ArticleCard[];
  createdAt: string;
};

export type ChatEvent =
  | { type: "meta"; conversationId: string; remaining: number }
  | { type: "delta"; text: string }
  | { type: "end"; message: ChatMessageView | null; offerHandover: boolean; reason: string | null; remaining: number }
  | { type: "limit"; limit: number }
  | { type: "error"; message: string };

function ownerWhere(identity: ChatIdentity) {
  if (identity.userId) return { userId: identity.userId };
  if (identity.visitorId) return { visitorId: identity.visitorId };
  throw new Error("Chat identity missing");
}

async function openConversation(identity: ChatIdentity) {
  return db.chatConversation.findFirst({
    where: { ...ownerWhere(identity), status: { in: ["bot", "ticket"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, satisfaction: true, ticket: { select: { id: true, status: true } } },
  });
}

export async function dailyLimit(identity: ChatIdentity): Promise<number> {
  const pricing = await getPricing();
  return identity.userId ? pricing.chatDailyUser : pricing.chatDailyVisitor;
}

/** User messages sent today (Lagos time), across all of this person's conversations. */
export async function messagesToday(identity: ChatIdentity, now = new Date()): Promise<number> {
  return db.chatMessage.count({
    where: { sender: "user", createdAt: { gte: lagosDayStart(now) }, conversation: ownerWhere(identity) },
  });
}

function toView(m: { id: string; sender: string; text: string; helpful: boolean | null; toolCalls: unknown; createdAt: Date }): ChatMessageView {
  const tools = m.toolCalls as { articles?: ArticleCard[] } | null;
  return {
    id: m.id,
    sender: m.sender === "agent" ? "agent" : m.sender === "assistant" ? "assistant" : "user",
    text: m.text,
    helpful: m.helpful,
    articles: tools?.articles?.length ? tools.articles : undefined,
    createdAt: m.createdAt.toISOString(),
  };
}

const MESSAGE_SELECT = { id: true, sender: true, text: true, helpful: true, toolCalls: true, createdAt: true } as const;

/** The open conversation (if any) with its messages, the messages left today and whether to show a nudge. */
export async function chatState(identity: ChatIdentity) {
  const [conversation, used, limit] = await Promise.all([openConversation(identity), messagesToday(identity), dailyLimit(identity)]);
  const messages = conversation
    ? await db.chatMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: "asc" }, take: 200, select: MESSAGE_SELECT })
    : [];
  return {
    conversationId: conversation?.id ?? null,
    status: conversation?.status ?? "bot",
    satisfaction: conversation?.satisfaction ?? null,
    messages: messages.map(toView),
    remaining: remainingMessages(used, limit),
    limit,
    proactive: identity.userId ? await groupClosingSoon(identity.userId) : false,
  };
}

/** The user has an open group that closes within 6 hours (for the proactive prompt). */
async function groupClosingSoon(userId: string): Promise<boolean> {
  const now = new Date();
  const seat = await db.groupSeat.findFirst({
    where: { userId, group: { status: "open", expiresAt: { gt: now, lt: new Date(now.getTime() + 6 * 60 * 60 * 1000) } } },
    select: { id: true },
  });
  return Boolean(seat);
}

async function saveAssistant(conversationId: string, text: string, extra: { toolCalls?: object; snapshotId?: string; noAnswer?: boolean } = {}) {
  const [message] = await db.$transaction([
    db.chatMessage.create({
      data: { conversationId, sender: "assistant", text, toolCalls: extra.toolCalls, snapshotId: extra.snapshotId, noAnswer: extra.noAnswer ?? false },
      select: MESSAGE_SELECT,
    }),
    db.chatConversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date(), ...(extra.noAnswer ? { unanswered: true } : {}) } }),
  ]);
  return toView(message);
}

async function logUsage(identity: ChatIdentity, result: { provider: string; model: string; usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number }; latencyMs: number } | null, status: "ok" | "error") {
  const usage = result?.usage ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  const costUsd = result ? roundUsd(estimateCostUsd(TASK_ROUTES[CHAT_TASK].tier, { cacheWriteTokens: 0, ...usage })) : 0;
  await db.usageEvent
    .create({
      data: {
        userId: identity.userId,
        task: CHAT_TASK,
        provider: result?.provider ?? "anthropic",
        model: result?.model ?? "unknown",
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        costUsd: costUsd.toFixed(6),
        latencyMs: result?.latencyMs ?? null,
        status,
      },
    })
    .catch((error) => console.error(JSON.stringify({ event: "chat.usage_log_failed", error: error instanceof Error ? error.name : "UnknownError" })));
}

/**
 * Answers one message. Refusals and handover triggers are answered in code; everything else goes to the
 * model with the live knowledge table, the user's own read-only lookups and matching help articles.
 * `retry` reuses the last user message instead of storing it again.
 */
export async function answer(identity: ChatIdentity, input: { text: string; page?: string | null; retry?: boolean }, emit: (event: ChatEvent) => void): Promise<void> {
  const text = maskSensitive(input.text.trim().slice(0, MAX_MESSAGE_CHARS));
  if (!text) return emit({ type: "error", message: C.error });

  const [used, limit] = await Promise.all([messagesToday(identity), dailyLimit(identity)]);
  let conversation = await openConversation(identity);
  const last = conversation
    ? await db.chatMessage.findFirst({ where: { conversationId: conversation.id }, orderBy: { createdAt: "desc" }, select: { sender: true, text: true } })
    : null;
  const reuse = Boolean(input.retry && last?.sender === "user" && last.text === text);
  if (!reuse && used >= limit) return emit({ type: "limit", limit });

  if (!conversation) {
    conversation = await db.chatConversation.create({
      data: { userId: identity.userId, visitorId: identity.userId ? null : identity.visitorId },
      select: { id: true, status: true, satisfaction: true, ticket: { select: { id: true, status: true } } },
    });
  }
  const conversationId = conversation.id;
  if (!reuse) {
    await db.chatMessage.create({ data: { conversationId, sender: "user", text } });
    await db.chatConversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date() } });
  }
  const remaining = remainingMessages(used + (reuse ? 0 : 1), limit);
  emit({ type: "meta", conversationId, remaining });

  // Passed to the team: new messages join the ticket instead of going to the assistant.
  if (conversation.status === "ticket" && conversation.ticket) {
    await db.supportTicket.update({
      where: { id: conversation.ticket.id },
      data: {
        lastActivityAt: new Date(),
        status: conversation.ticket.status === "new" ? "new" : "in_progress",
        resolvedAt: null,
        messages: { create: { authorId: identity.userId, body: text } },
      },
    });
    return emit({ type: "end", message: null, offerHandover: false, reason: null, remaining });
  }

  const refusal = refusalFor(text);
  if (refusal) {
    const message = await saveAssistant(conversationId, C.refusals[refusal], { toolCalls: { refusal } });
    return emit({ type: "end", message, offerHandover: false, reason: null, remaining });
  }

  const trigger = handoverTrigger(text);
  if (trigger) {
    const message = await saveAssistant(conversationId, C.triggerReplies[trigger] ?? C.handover.offer, { toolCalls: { handoverOffer: trigger } });
    return emit({ type: "end", message, offerHandover: true, reason: trigger, remaining });
  }

  const [tools, knowledge, history] = await Promise.all([
    runTools(identity.userId, intentsFor(text), text),
    currentKnowledge(),
    db.chatMessage.findMany({ where: { conversationId }, orderBy: { createdAt: "desc" }, take: HISTORY_LIMIT, select: { sender: true, text: true } }),
  ]);
  const messages: ModelMessage[] = history.reverse().map((m, i, all) =>
    m.sender === "user"
      ? { role: "user", content: i === all.length - 1 ? wrapUserText(m.text) : m.text }
      : { role: "assistant", content: m.sender === "agent" ? `(Support team) ${m.text}` : m.text },
  );
  // The provider needs the conversation to start with the user.
  while (messages.length && messages[0].role !== "user") messages.shift();

  const filter = new MarkerFilter();
  let full = "";
  let result: GenerateResult | null = null;
  try {
    const stream = generate({
      task: CHAT_TASK,
      system: CHAT_SYSTEM,
      systemData: chatSystemData({ knowledge: knowledge.text, tools: toolDataBlock(tools), page: input.page ?? null, signedIn: Boolean(identity.userId), nowIso: new Date().toISOString() }),
      messages,
      stream: true,
    });
    for await (const delta of stream) {
      full += delta;
      const safe = filter.push(delta);
      if (safe) emit({ type: "delta", text: safe });
    }
    const tail = filter.flush();
    if (tail) emit({ type: "delta", text: tail });
    result = await stream.result;
  } catch (error) {
    console.error(JSON.stringify({ event: "chat.reply_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    await logUsage(identity, null, "error");
    return emit({ type: "error", message: C.error });
  }
  await logUsage(identity, result, "ok");

  const parsed = parseMarkers(full);
  const replyText = parsed.text || C.triggerReplies.failed_attempts;
  const noAnswer = parsed.noAnswer || !parsed.text;
  const failedBefore = noAnswer ? await db.chatMessage.count({ where: { conversationId, sender: "assistant", noAnswer: true } }) : 0;
  let reason: HandoverReason | null = null;
  if (tools.failed) reason = "tool_failure";
  else if (noAnswer && failedBefore + 1 >= FAILED_ATTEMPTS_FOR_HANDOVER) reason = "failed_attempts";
  else if (parsed.handover) reason = "low_confidence";

  const message = await saveAssistant(conversationId, replyText, {
    toolCalls: { promptVersion: CHAT_PROMPT_VERSION, calls: tools.calls, articles: tools.articles, handoverOffer: reason },
    snapshotId: knowledge.id,
    noAnswer,
  });
  emit({ type: "end", message, offerHandover: reason !== null, reason, remaining });
}

export function transcriptLines(messages: { sender: string; text: string; createdAt: Date }[]): string {
  const who = (s: string) => (s === "user" ? C.youLabel : s === "agent" ? C.agentLabel : C.name);
  return messages.map((m) => `[${m.createdAt.toISOString().slice(0, 16).replace("T", " ")}] ${who(m.sender)}: ${m.text}`).join("\n\n");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Turns the open chat into a ticket with the transcript and (for signed-in users) the context pack. */
export async function handover(identity: ChatIdentity, input: { reason?: string | null; email?: string | null }): Promise<{ ok: true; message: ChatMessageView; hours: number } | { ok: false; error: string }> {
  const email = input.email?.trim().toLowerCase() || null;
  if (!identity.userId && (!email || !EMAIL.test(email))) return { ok: false, error: C.handover.emailRequired };
  const conversation = await openConversation(identity);
  const reason = input.reason && input.reason in C.handoverReasons ? input.reason : "manual";
  let conversationId = conversation?.id;
  if (conversation?.status === "ticket") return { ok: false, error: C.handover.doneShort };
  if (!conversationId) {
    conversationId = (await db.chatConversation.create({ data: { userId: identity.userId, visitorId: identity.userId ? null : identity.visitorId }, select: { id: true } })).id;
  }
  const messages = await db.chatMessage.findMany({ where: { conversationId }, orderBy: { createdAt: "asc" }, take: 200, select: { sender: true, text: true, createdAt: true } });
  const pricing = await getPricing();
  const category = ticketCategoryFor(reason as HandoverReason);
  try {
    await createTicket({
      userId: identity.userId,
      contactEmail: email,
      category,
      subject: `Chat: ${C.handoverReasons[reason]}`,
      body: `${C.transcriptTicketIntro}\n\n${transcriptLines(messages) || "(No messages)"}`,
      conversationId,
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "chat.handover_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return { ok: false, error: C.handover.failed };
  }
  const hours = category === "payments" ? pricing.supportSlaPaymentHours : pricing.supportSlaOtherHours;
  await db.chatConversation.update({ where: { id: conversationId }, data: { status: "ticket", handoverReason: reason } });
  const message = await saveAssistant(conversationId, C.handover.done(hours), { toolCalls: { handover: reason } });
  return { ok: true, message, hours };
}

/** Thumbs up or down on one of the assistant's replies in this person's own chat. */
export async function rateMessage(identity: ChatIdentity, messageId: string, helpful: boolean): Promise<boolean> {
  const { count } = await db.chatMessage.updateMany({ where: { id: messageId, sender: "assistant", conversation: ownerWhere(identity) }, data: { helpful } });
  return count > 0;
}

export async function rateConversation(identity: ChatIdentity, score: number): Promise<boolean> {
  if (!Number.isInteger(score) || score < 1 || score > 5) return false;
  const conversation = await openConversation(identity);
  if (!conversation) return false;
  await db.chatConversation.update({ where: { id: conversation.id }, data: { satisfaction: score } });
  return true;
}

/** Closes the open chat; the next message starts a new one. Tickets stay open. */
export async function clearChat(identity: ChatIdentity): Promise<void> {
  await db.chatConversation.updateMany({ where: { ...ownerWhere(identity), status: { in: ["bot", "ticket"] } }, data: { status: "closed" } });
}

export async function transcript(identity: ChatIdentity): Promise<string | null> {
  const conversation = await openConversation(identity);
  if (!conversation) return null;
  const messages = await db.chatMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: "asc" }, select: { sender: true, text: true, createdAt: true } });
  return `${C.transcriptTitle}\n\n${transcriptLines(messages)}\n`;
}
