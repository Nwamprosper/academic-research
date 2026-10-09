"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRightIcon, ThumbDownIcon, ThumbUpIcon } from "@/components/icons";
import { cx } from "@/components/ui";
import { CHAT_COPY } from "@/lib/copy/chat";

const C = CHAT_COPY;

export type ArticleCard = { slug: string; title: string; answer: string };

export type ChatMessage = {
  id: string;
  sender: "user" | "assistant" | "agent";
  text: string;
  helpful: boolean | null;
  articles?: ArticleCard[];
  createdAt: string;
};

/** Inline **bold** and links to pages inside the app (`/help/...` or `[label](/path)`); never external links. */
function inline(text: string, onNavigate: () => void): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(\/[^)\s]*\)|(?<![\w/])\/(?:help|pricing|checkout|groups|account|status|terms|privacy)(?:\/[\w\-#/?=&.]*)?)/g);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const md = part.match(/^\[([^\]]+)\]\((\/[^)\s]*)\)$/);
    const href = md ? md[2] : part.startsWith("/") ? part.replace(/[.,;:]+$/, "") : null;
    if (href && href.startsWith("/") && !href.startsWith("//")) {
      return (
        <Link key={i} href={href} onClick={onNavigate} className="font-medium text-accent underline underline-offset-2">
          {md ? md[1] : href}
        </Link>
      );
    }
    return part;
  });
}

export function ChatText({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className="space-y-2">
      {blocks.map((block, b) => {
        const lines = block.split("\n").filter((l) => l.trim());
        if (lines.length && lines.every((l) => /^\s*([-*]|\d+\.)\s/.test(l))) {
          return (
            <ul key={b} className="list-disc space-y-1 pl-4">
              {lines.map((l, k) => (
                <li key={k}>{inline(l.replace(/^\s*([-*]|\d+\.)\s/, ""), onNavigate)}</li>
              ))}
            </ul>
          );
        }
        return <p key={b}>{inline(lines.join(" "), onNavigate)}</p>;
      })}
    </div>
  );
}

export function MessageBubble({
  message,
  onRate,
  onNavigate,
}: {
  message: ChatMessage;
  onRate: (id: string, helpful: boolean) => void;
  onNavigate: () => void;
}) {
  const mine = message.sender === "user";
  return (
    <div className={cx("flex flex-col gap-1.5", mine ? "items-end" : "items-start")}>
      {message.sender === "agent" && <span className="px-1 text-xs font-semibold text-accent-ink">{C.agentLabel}</span>}
      <div
        className={cx(
          "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
          mine ? "rounded-br-md bg-accent text-on-accent" : message.sender === "agent" ? "rounded-bl-md border border-accent/30 bg-accent-soft text-ink" : "rounded-bl-md bg-sunken text-ink",
        )}
      >
        {mine ? <p className="whitespace-pre-wrap break-words">{message.text}</p> : <ChatText text={message.text} onNavigate={onNavigate} />}
      </div>
      {message.articles?.length ? (
        <div className="flex w-full max-w-[85%] flex-col gap-1.5">
          {message.articles.map((a) => (
            <Link
              key={a.slug}
              href={`/help/guides/${a.slug}`}
              onClick={onNavigate}
              className="group rounded-xl border border-line bg-surface px-3 py-2 text-left transition-colors hover:border-accent"
            >
              <span className="block text-sm font-semibold text-ink">{a.title}</span>
              <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{a.answer}</span>
              <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent">
                {C.readMore}
                <ArrowRightIcon className="size-3" />
              </span>
            </Link>
          ))}
        </div>
      ) : null}
      {message.sender === "assistant" && !message.id.startsWith("local-") && (
        <div className="flex items-center gap-1 px-1">
          <button
            type="button"
            onClick={() => onRate(message.id, true)}
            aria-label={C.helpful}
            aria-pressed={message.helpful === true}
            className={cx("grid size-7 place-items-center rounded-md transition-colors hover:bg-sunken", message.helpful === true ? "text-accent" : "text-faint")}
          >
            <ThumbUpIcon className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRate(message.id, false)}
            aria-label={C.notHelpful}
            aria-pressed={message.helpful === false}
            className={cx("grid size-7 place-items-center rounded-md transition-colors hover:bg-sunken", message.helpful === false ? "text-danger" : "text-faint")}
          >
            <ThumbDownIcon className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export function TypingDots() {
  return (
    <div className="flex items-start" role="status" aria-label={C.typing}>
      <div className="flex gap-1 rounded-2xl rounded-bl-md bg-sunken px-3.5 py-3">
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-1.5 animate-pulse rounded-full bg-faint" style={{ animationDelay: `${i * 150}ms` }} />
        ))}
      </div>
    </div>
  );
}
