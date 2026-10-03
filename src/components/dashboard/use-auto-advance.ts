"use client";

import { useEffect, useRef, useState, type FocusEvent } from "react";
import { useReducedMotion } from "../use-reduced-motion";

/**
 * Calls `onTick` every `intervalMs` while the tab is visible, nothing inside is hovered or focused, the user
 * has not paused it, and reduced motion is off. Spread `pauseHandlers` on the container.
 */
export function useAutoAdvance(intervalMs: number, onTick: () => void, enabled = true) {
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [cycle, setCycle] = useState(0);
  const tick = useRef(onTick);

  useEffect(() => {
    tick.current = onTick;
  });

  const running = enabled && !reducedMotion && !userPaused && !hovered && !focused;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      tick.current();
      setCycle((c) => c + 1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [running, intervalMs]);

  return {
    running,
    /** Changes on every automatic step and whenever the timer restarts, for keying a progress bar. */
    cycle: `${cycle}-${running ? 1 : 0}`,
    available: enabled && !reducedMotion,
    userPaused,
    toggleUserPaused: () => setUserPaused((v) => !v),
    pauseHandlers: {
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
      onFocus: () => setFocused(true),
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      },
    },
  };
}
