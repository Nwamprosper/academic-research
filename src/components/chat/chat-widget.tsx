"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChatIcon, MoreIcon, SendIcon, XIcon } from "@/components/icons";
import { cx } from "@/components/ui";
import { useDictation } from "@/components/use-dictation";
import { VoiceInputButton } from "@/components/voice-input-button";
import { CHAT_COPY } from "@/lib/copy/chat";
import { MessageBubble, TypingDots, type ArticleCard, type ChatMessage } from "./chat-parts";

const C = CHAT_COPY;
const SEEN_KEY = "ar_chat_seen";
const NUDGED_KEY = "ar_chat_nudged";
const DISMISSED_KEY = "ar_chat_nudge_dismissed";
const NUDGE_QUIET_MS = 7 * 24 * 60 * 60 * 1000;
const PRICING_DELAY_MS = 45_000;
const POLL_MS = 60_000;

export type NudgeKind = "pricing" | "checkout" | "group";
/** Other components ask for a proactive prompt with `window.dispatchEvent(new CustomEvent(CHAT_NUDGE_EVENT, { detail: kind }))`. */
export const CHAT_NUDGE_EVENT = "ar-chat-nudge";

type ChatState = {
  enabled: boolean;
  signedIn?: boolean;
  status?: string;
  satisfaction?: number | null;
  messages?: ChatMessage[];
  remaining?: number | null;
  proactive?: boolean;
};

type StreamEvent =
  | { type: "meta"; conversationId: string; remaining: number }
  | { type: "delta"; text: string }
  | { type: "end"; message: (ChatMessage & { articles?: ArticleCard[] }) | null; offerHandover: boolean; reason: string | null; remaining: number }
  | { type: "limit"; limit: number }
  | { type: "error"; message: string };

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

function lastReplyId(messages: ChatMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].sender !== "user") return messages[i].id;
  return null;
}

async function postJson(url: string, body: unknown) {
  return fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export function ChatWidget({ userName }: { userName: string | null }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [signedIn, setSignedIn] = useState(Boolean(userName));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [ticket, setTicket] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [limitHit, setLimitHit] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ text: string; message: string } | null>(null);
  const [offer, setOffer] = useState<{ reason: string | null } | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverReason, setHandoverReason] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [handoverError, setHandoverError] = useState<string | null>(null);
  const [handoverBusy, setHandoverBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [unread, setUnread] = useState(false);
  const [nudge, setNudge] = useState<NudgeKind | null>(null);
  const [satisfaction, setSatisfaction] = useState<number | null>(null);
  const [ratedThanks, setRatedThanks] = useState(false);
  const [paramOpened, setParamOpened] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  const busyRef = useRef(busy);
  useEffect(() => {
    openRef.current = open;
    busyRef.current = busy;
  }, [open, busy]);

  const dictation = useDictation({ value: input, onChange: setInput, maxLength: 2000, inputRef });

  const applyState = useCallback((data: ChatState) => {
    setEnabled(data.enabled);
    if (!data.enabled) return;
    setSignedIn(Boolean(data.signedIn));
    const list = data.messages ?? [];
    setMessages(list);
    setTicket(data.status === "ticket");
    setRemaining(data.remaining ?? null);
    setSatisfaction(data.satisfaction ?? null);
    const last = lastReplyId(list);
    if (last && !openRef.current && localStorage.getItem(SEEN_KEY) !== last) setUnread(true);
  }, []);

  const load = useCallback(async () => {
    const res = await fetch("/api/chat", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return null;
    const data = (await res.json()) as ChatState;
    applyState(data);
    return data;
  }, [applyState]);

  const tryNudge = useCallback((kind: NudgeKind) => {
    if (openRef.current || busyRef.current) return;
    if (sessionStorage.getItem(NUDGED_KEY)) return;
    const dismissed = Number(localStorage.getItem(DISMISSED_KEY) ?? 0);
    if (dismissed && Date.now() - dismissed < NUDGE_QUIET_MS) return;
    // Never while a document is being written.
    if (document.querySelector('[aria-busy="true"]')) return;
    sessionStorage.setItem(NUDGED_KEY, "1");
    setNudge(kind);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/chat", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<ChatState>) : null))
      .then((data) => {
        if (cancelled || !data) return;
        applyState(data);
        if (data.proactive) tryNudge("group");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [applyState, tryNudge]);

  // Replies from the team arrive while the chat is closed.
  useEffect(() => {
    if (!ticket) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [ticket, load]);

  useEffect(() => {
    if (pathname !== "/pricing") return;
    const timer = window.setTimeout(() => tryNudge("pricing"), PRICING_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [pathname, tryNudge]);

  useEffect(() => {
    const onNudge = (e: Event) => {
      const kind = (e as CustomEvent<NudgeKind>).detail;
      if (kind === "pricing" || kind === "checkout" || kind === "group") tryNudge(kind);
    };
    window.addEventListener(CHAT_NUDGE_EVENT, onNudge);
    return () => window.removeEventListener(CHAT_NUDGE_EVENT, onNudge);
  }, [tryNudge]);

  const openChat = useCallback(() => {
    setOpen(true);
    setNudge(null);
    setUnread(false);
    window.setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  // `/help?chat=1` (and any page with ?chat=1) opens the chat once per link; `&person=1` (the Help Centre's
  // "Chat with a person") goes straight to the hand-over step.
  const chatParam = searchParams.get("chat") === "1" ? `${pathname}?${searchParams.toString()}` : null;
  if (chatParam && chatParam !== paramOpened) {
    setParamOpened(chatParam);
    setOpen(true);
    setNudge(null);
    setUnread(false);
    if (searchParams.get("person") === "1") {
      setHandoverReason("asked_for_person");
      setHandoverOpen(true);
      setHandoverError(null);
      setOffer(null);
    }
  }

  useEffect(() => {
    const last = open ? lastReplyId(messages) : null;
    if (last) localStorage.setItem(SEEN_KEY, last);
  }, [open, messages]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streaming, open, offer, handoverOpen, failed]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function send(raw: string, retry = false) {
    const text = raw.trim();
    if (!text || busy || !online) return;
    const localId = `local-${Date.now()}`;
    if (!retry) setMessages((list) => [...list, { id: localId, sender: "user", text, helpful: null, createdAt: new Date().toISOString() }]);
    setInput("");
    setBusy(true);
    setStreaming("");
    setFailed(null);
    setOffer(null);
    setLimitHit(null);
    try {
      const res = await postJson("/api/chat", { text, page: pathname, retry });
      if (!res.ok || !res.body) throw new Error("request failed");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let ended = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const event = JSON.parse(line) as StreamEvent;
          if (event.type === "meta") setRemaining(event.remaining);
          else if (event.type === "delta") setStreaming((s) => (s ?? "") + event.text);
          else if (event.type === "end") {
            ended = true;
            setRemaining(event.remaining);
            const reply = event.message;
            if (reply) setMessages((list) => [...list, reply]);
            if (event.offerHandover) setOffer({ reason: event.reason });
          } else if (event.type === "limit") {
            ended = true;
            setLimitHit(event.limit);
            setRemaining(0);
            setMessages((list) => list.filter((m) => m.id !== localId));
          } else if (event.type === "error") {
            ended = true;
            setFailed({ text, message: event.message });
          }
        }
      }
      if (!ended) setFailed({ text, message: C.error });
    } catch {
      setFailed({ text, message: C.error });
    } finally {
      setBusy(false);
      setStreaming(null);
    }
  }

  async function rate(id: string, helpful: boolean) {
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, helpful } : m)));
    await postJson("/api/chat/feedback", { messageId: id, helpful }).catch(() => null);
  }

  async function rateChat(score: number) {
    setSatisfaction(score);
    setRatedThanks(true);
    await postJson("/api/chat/feedback", { satisfaction: score }).catch(() => null);
  }

  function startHandover(reason: string | null) {
    setHandoverReason(reason);
    setHandoverOpen(true);
    setHandoverError(null);
    setOffer(null);
  }

  async function confirmHandover() {
    if (handoverBusy) return;
    setHandoverBusy(true);
    setHandoverError(null);
    try {
      const res = await postJson("/api/chat/handover", { reason: handoverReason, email: signedIn ? null : email });
      const data = (await res.json()) as { ok: boolean; message?: ChatMessage; error?: string };
      if (!data.ok || !data.message) {
        setHandoverError(data.error ?? C.handover.failed);
        return;
      }
      const reply = data.message;
      setMessages((list) => [...list, reply]);
      setTicket(true);
      setHandoverOpen(false);
    } catch {
      setHandoverError(C.handover.failed);
    } finally {
      setHandoverBusy(false);
    }
  }

  async function clearChat() {
    setMenuOpen(false);
    if (!window.confirm(C.clearConfirm)) return;
    await postJson("/api/chat/clear", {}).catch(() => null);
    setMessages([]);
    setTicket(false);
    setOffer(null);
    setFailed(null);
    setHandoverOpen(false);
    setSatisfaction(null);
    setRatedThanks(false);
  }

  function dismissNudge() {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    setNudge(null);
  }

  if (!enabled) return null;

  const assistantReplies = messages.filter((m) => m.sender === "assistant").length;
  const showRating = !busy && satisfaction === null && (ticket || assistantReplies >= 3) && messages[messages.length - 1]?.sender !== "user";
  const closePanel = () => setOpen(false);

  return (
    <>
      {!open && nudge && (
        <div className="animate-fade-up fixed bottom-40 right-4 z-40 w-72 min-[600px]:bottom-22 rounded-2xl border border-line bg-surface p-4 shadow-pop" role="dialog" aria-label={C.name}>
          <p className="text-sm text-ink">{C.proactive[nudge]}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={openChat} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent">
              {C.proactive.open}
            </button>
            <button type="button" onClick={dismissNudge} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-sunken">
              {C.proactive.dismiss}
            </button>
          </div>
        </div>
      )}

      {!open && (
        <button
          type="button"
          onClick={openChat}
          aria-label={C.launcher}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-40 grid size-14 place-items-center rounded-full bg-accent text-on-accent shadow-pop transition-transform hover:scale-105 min-[600px]:bottom-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/30 print:hidden"
        >
          <ChatIcon className="size-6" />
          {unread && <span className="absolute right-0.5 top-0.5 size-3.5 rounded-full bg-danger ring-2 ring-canvas" aria-hidden="true" />}
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label={C.name}
          className="animate-fade-up fixed inset-x-0 bottom-0 z-[60] flex h-[90dvh] flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-pop sm:inset-x-auto sm:bottom-5 sm:right-5 sm:h-[560px] sm:max-h-[calc(100dvh-2.5rem)] sm:w-[380px] sm:rounded-2xl print:hidden"
        >
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink">
              <ChatIcon className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink">{C.name}</p>
              <p className="text-xs text-muted">{C.subtitle}</p>
            </div>
            {!ticket && (
              <button type="button" onClick={() => startHandover("asked_for_person")} className="rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:bg-accent-soft">
                {C.talkToPerson}
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label={C.menu}
                aria-expanded={menuOpen}
                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
              >
                <MoreIcon className="size-4" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-9 z-10 w-52 rounded-xl border border-line bg-surface p-1 shadow-pop" role="menu">
                  <a href="/api/chat/transcript" download role="menuitem" onClick={() => setMenuOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-ink hover:bg-sunken">
                    {C.menuItems.transcript}
                  </a>
                  <button type="button" role="menuitem" onClick={clearChat} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-sunken">
                    {C.menuItems.clear}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPrivacyOpen((v) => !v);
                      setMenuOpen(false);
                    }}
                    className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-sunken"
                  >
                    {C.menuItems.privacy}
                  </button>
                </div>
              )}
            </div>
            <button type="button" onClick={closePanel} aria-label={C.close} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink">
              <XIcon className="size-4" />
            </button>
          </header>

          {privacyOpen && (
            <div className="border-b border-line bg-sunken px-4 py-3 text-xs leading-relaxed text-muted">
              <p>{C.privacyNote}</p>
              <Link href="/privacy" onClick={closePanel} className="mt-1 inline-block font-medium text-accent underline underline-offset-2">
                {C.privacyLink}
              </Link>
            </div>
          )}
          {!online && <p className="border-b border-line bg-tone-amber-soft px-4 py-2 text-xs text-ink">{C.offline}</p>}
          {ticket && (
            <div className="flex items-center justify-between gap-2 border-b border-line bg-accent-soft px-4 py-2 text-xs text-accent-ink">
              <span>{C.ticketNote}</span>
              {signedIn && (
                <Link href="/help/contact" onClick={closePanel} className="shrink-0 font-semibold underline underline-offset-2">
                  {C.handover.viewTickets}
                </Link>
              )}
            </div>
          )}

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {messages.length === 0 && (
              <>
                <MessageBubble
                  message={{ id: "local-greeting", sender: "assistant", text: C.greeting(userName), helpful: null, createdAt: "" }}
                  onRate={rate}
                  onNavigate={closePanel}
                />
                <div className="flex flex-wrap gap-2">
                  {C.chips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={busy}
                      onClick={() => (chip === C.talkToPerson ? startHandover("asked_for_person") : send(chip))}
                      className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </>
            )}
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} onRate={rate} onNavigate={closePanel} />
            ))}
            {streaming !== null &&
              (streaming ? (
                <MessageBubble message={{ id: "local-streaming", sender: "assistant", text: streaming, helpful: null, createdAt: "" }} onRate={rate} onNavigate={closePanel} />
              ) : (
                <TypingDots />
              ))}

            {failed && (
              <div className="flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-ink" role="alert">
                <span className="flex-1">{failed.message}</span>
                <button type="button" onClick={() => send(failed.text, true)} className="rounded-lg bg-surface px-2.5 py-1 text-xs font-semibold text-ink shadow-sm">
                  {C.retry}
                </button>
              </div>
            )}

            {offer && !ticket && !handoverOpen && (
              <div className="rounded-xl border border-line bg-surface p-3 text-sm">
                <p className="text-ink">{C.handover.offer}</p>
                <button type="button" onClick={() => startHandover(offer.reason)} className="mt-2 rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent">
                  {C.handover.confirm}
                </button>
              </div>
            )}

            {handoverOpen && !ticket && (
              <form
                className="space-y-2 rounded-xl border border-line bg-surface p-3 text-sm"
                onSubmit={(e) => {
                  e.preventDefault();
                  confirmHandover();
                }}
              >
                <p className="text-muted">{C.handover.consent}</p>
                {!signedIn && (
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-ink">{C.handover.emailLabel}</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={C.handover.emailPlaceholder}
                      autoComplete="email"
                      className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                    />
                  </label>
                )}
                {handoverError && (
                  <p className="text-xs text-danger" role="alert">
                    {handoverError}{" "}
                    {handoverError === C.handover.failed && (
                      <Link href="/help/contact" onClick={closePanel} className="underline">
                        {C.limitLink}
                      </Link>
                    )}
                  </p>
                )}
                <div className="flex gap-2">
                  <button type="submit" disabled={handoverBusy} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60">
                    {handoverBusy ? C.handover.sending : C.handover.confirm}
                  </button>
                  <button type="button" onClick={() => setHandoverOpen(false)} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-sunken">
                    {C.proactive.dismiss}
                  </button>
                </div>
              </form>
            )}

            {limitHit !== null && (
              <div className="rounded-xl border border-line bg-sunken p-3 text-sm text-ink">
                <p>{C.limit(limitHit)}</p>
                <Link href="/help/contact" onClick={closePanel} className="mt-1 inline-block font-semibold text-accent underline underline-offset-2">
                  {C.limitLink}
                </Link>
              </div>
            )}

            {showRating && (
              <div className="rounded-xl border border-line bg-surface p-3 text-sm">
                <p className="text-ink">{C.satisfaction.prompt}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {C.satisfaction.options.map((label, i) => (
                    <button key={label} type="button" onClick={() => rateChat(i + 1)} className="rounded-full border border-line px-2.5 py-1 text-xs text-ink hover:border-accent hover:text-accent">
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {ratedThanks && <p className="text-center text-xs text-muted">{C.satisfaction.thanks}</p>}
          </div>

          <form
            className="border-t border-line px-3 pb-3 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            {remaining !== null && remaining <= 5 && remaining > 0 && <p className="px-1 pb-1 text-xs text-faint">{C.left(remaining)}</p>}
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                rows={1}
                maxLength={2000}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(input);
                  }
                }}
                placeholder={C.placeholder}
                aria-label={C.placeholder}
                className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none"
              />
              <VoiceInputButton dictation={dictation} />
              <button
                type="submit"
                disabled={busy || !input.trim() || !online}
                aria-label={C.send}
                className={cx("grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-on-accent transition-opacity", (busy || !input.trim() || !online) && "opacity-50")}
              >
                <SendIcon className="size-4" />
              </button>
            </div>
            <p className="mt-2 text-center text-[11px] text-faint">{C.footer}</p>
          </form>
        </section>
      )}
    </>
  );
}
