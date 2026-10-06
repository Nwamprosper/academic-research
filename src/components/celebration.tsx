"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { WALLET_EVENT } from "@/lib/billing/types";
import { BILLING_COPY } from "@/lib/copy/billing";
import { CoinIcon } from "./icons";
import { buttonClass } from "./ui";

const COINS = 28;
const COUNT_MS = 1600;

/** Deterministic spread (same on the server and the client): position, size, timing and drift per coin. */
function coinStyle(i: number): CSSProperties {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    left: `${Math.round(r(1) * 100)}%`,
    width: `${18 + Math.round(r(2) * 18)}px`,
    height: `${18 + Math.round(r(2) * 18)}px`,
    ["--delay" as string]: `${Math.round(r(3) * 900)}ms`,
    ["--fall" as string]: `${2200 + Math.round(r(4) * 1400)}ms`,
    ["--drift" as string]: `${Math.round((r(5) - 0.5) * 120)}px`,
    ["--spin" as string]: `${Math.round(180 + r(6) * 720)}deg`,
  };
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Full-screen celebration after a purchase or top-up (the only blocking coin moment): a coin shower, a
 * counter that counts up, "Congratulations" and "Start working". Skip closes it at once; with reduced motion
 * it fades in with the final number.
 */
export function Celebration({ coins, subscription = false, next = "/" }: { coins: number; subscription?: boolean; next?: string }) {
  const router = useRouter();
  const titleId = useId();
  const startRef = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState(0);
  const [open, setOpen] = useState(true);
  const C = BILLING_COPY.celebration;

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(WALLET_EVENT));
    startRef.current?.focus();
    if (prefersReducedMotion()) {
      const frame = requestAnimationFrame(() => setShown(coins));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_MS);
      setShown(Math.round(coins * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [coins]);

  function finish() {
    setOpen(false);
    router.push(next);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (!open) return null;
  const count = shown.toLocaleString("en-GB");

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-[80] flex items-center justify-center overflow-hidden bg-canvas/95 p-6 backdrop-blur">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {Array.from({ length: COINS }, (_, i) => (
          <CoinIcon key={i} className="coin-shower absolute -top-12" style={coinStyle(i)} />
        ))}
      </div>
      <div className="celebrate-pop relative w-full max-w-sm text-center">
        <CoinIcon className="mx-auto size-16" />
        <p className="mt-4 text-5xl font-bold tabular-nums tracking-tight text-ink" aria-live="polite">
          {count}
        </p>
        <h2 id={titleId} className="mt-3 text-2xl font-bold tracking-tight text-ink">
          {C.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">{subscription ? C.subscription(coins.toLocaleString("en-GB")) : C.body(coins.toLocaleString("en-GB"))}</p>
        <div className="mt-6 flex flex-col items-center gap-2">
          <button ref={startRef} type="button" onClick={finish} className={buttonClass("primary", "lg", "w-full")}>
            {C.start}
          </button>
          <button type="button" onClick={() => setOpen(false)} className={buttonClass("ghost", "sm")}>
            {C.skip}
          </button>
        </div>
      </div>
    </div>
  );
}
