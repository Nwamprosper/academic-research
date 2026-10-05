"use client";

import { useCallback, useTransition } from "react";

/**
 * `useTransition` for async work that may throw (network drops, server errors). A failure calls `onError`
 * instead of reaching the error boundary, so the button that started it settles and can be pressed again.
 */
export function useSafeTransition() {
  const [pending, start] = useTransition();
  const run = useCallback(
    (work: () => Promise<void>, onError: () => void) =>
      start(async () => {
        try {
          await work();
        } catch (error) {
          console.error(error);
          onError();
        }
      }),
    [],
  );
  return [pending, run] as const;
}
