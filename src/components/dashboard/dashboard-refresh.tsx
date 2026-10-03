"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const REFRESH_MS = 5 * 60 * 1000;

/**
 * Re-renders the server components every 5 minutes while the tab is visible (and on return to a tab left
 * longer than that), so emerging research and new papers since the last visit stay current. Cached cards
 * are served from cache; nothing refreshes while the user is typing in a field.
 */
export function DashboardRefresh() {
  const router = useRouter();

  useEffect(() => {
    let last = Date.now();
    function check() {
      if (document.visibilityState !== "visible" || Date.now() - last < REFRESH_MS) return;
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
      last = Date.now();
      router.refresh();
    }
    const id = window.setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);

  return null;
}
