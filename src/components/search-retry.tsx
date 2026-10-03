"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormState } from "@/lib/actions/state";
import { SEARCH_COPY } from "@/lib/copy";
import { Loader } from "./loader";

/** Waits between automatic attempts while the academic sources are busy (about 45 seconds in total). */
export const SEARCH_RETRY_DELAYS_MS = [3_000, 5_000, 8_000, 12_000, 15_000];

/**
 * Re-runs a search by itself when the server reports the sources as busy. `waiting` is true between attempts;
 * `gaveUp` once the attempts are spent (or the server asked the user to wait). Call `markSubmit` whenever a
 * search starts so a search the user started resets the count.
 */
export function useSearchRetry(state: FormState, resubmit: () => void) {
  const attemptsRef = useRef(0);
  const autoRef = useRef(false);
  const resubmitRef = useRef(resubmit);
  const [attempts, setAttempts] = useState(0);

  useEffect(() => {
    resubmitRef.current = resubmit;
  });

  useEffect(() => {
    if (state.busy !== "retry") return;
    const done = attemptsRef.current;
    if (done >= SEARCH_RETRY_DELAYS_MS.length) return;
    const timer = setTimeout(() => {
      attemptsRef.current = done + 1;
      setAttempts(done + 1);
      autoRef.current = true;
      resubmitRef.current();
    }, SEARCH_RETRY_DELAYS_MS[done]);
    return () => clearTimeout(timer);
  }, [state]);

  const markSubmit = useCallback(() => {
    if (autoRef.current) {
      autoRef.current = false;
      return;
    }
    attemptsRef.current = 0;
    setAttempts(0);
  }, []);

  const spent = attempts >= SEARCH_RETRY_DELAYS_MS.length;
  return {
    waiting: state.busy === "retry" && !spent,
    gaveUp: state.busy === "wait" || (state.busy === "retry" && spent),
    markSubmit,
  };
}

/** Calm status line for a busy search: never shown as an error. */
export function SearchBusyNotice({ waiting, className }: { waiting: boolean; className?: string }) {
  return (
    <p className={className ?? "flex items-center justify-center gap-2 text-center text-sm text-muted"} role="status">
      {waiting && <Loader silent className="text-accent" />}
      {waiting ? SEARCH_COPY.busy : SEARCH_COPY.unavailable}
    </p>
  );
}
