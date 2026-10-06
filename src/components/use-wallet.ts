"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WALLET_EVENT, type WalletSummary } from "@/lib/billing/types";

async function fetchWallet(): Promise<WalletSummary | null> {
  try {
    const r = await fetch("/api/wallet", { cache: "no-store" });
    return r.ok ? ((await r.json()) as WalletSummary) : null;
  } catch {
    return null;
  }
}

/**
 * The wallet as last reported: updated by WALLET_EVENT (with a summary in `detail`, or without one to
 * refetch). `onChange` sees the previous and next summary (the coin bag animates spends with it).
 */
export function useWallet(initial: WalletSummary, onChange?: (prev: WalletSummary, next: WalletSummary) => void) {
  const [summary, setSummary] = useState(initial);
  const latest = useRef(initial);
  const changed = useRef(onChange);

  useEffect(() => {
    changed.current = onChange;
  }, [onChange]);

  const apply = useCallback((next: WalletSummary) => {
    const prev = latest.current;
    latest.current = next;
    setSummary(next);
    changed.current?.(prev, next);
  }, []);

  useEffect(() => {
    const onUpdate = (event: Event) => {
      const detail = (event as CustomEvent<WalletSummary | undefined>).detail;
      if (detail) apply(detail);
      else fetchWallet().then((next) => next && apply(next));
    };
    window.addEventListener(WALLET_EVENT, onUpdate);
    return () => window.removeEventListener(WALLET_EVENT, onUpdate);
  }, [apply]);

  const refresh = useCallback(() => {
    fetchWallet().then((next) => next && apply(next));
  }, [apply]);

  return { summary, refresh };
}
