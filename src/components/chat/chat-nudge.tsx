"use client";

import { useEffect } from "react";
import { CHAT_NUDGE_EVENT, type NudgeKind } from "./chat-widget";

/** Asks the chat for a proactive prompt shortly after the page shows (the chat applies its own limits). */
export function ChatNudge({ kind, delayMs = 1500 }: { kind: NudgeKind; delayMs?: number }) {
  useEffect(() => {
    const timer = window.setTimeout(() => window.dispatchEvent(new CustomEvent(CHAT_NUDGE_EVENT, { detail: kind })), delayMs);
    return () => window.clearTimeout(timer);
  }, [kind, delayMs]);
  return null;
}
