"use client";

import { useLayoutEffect } from "react";
import { applyTextSize, forgetLegacyFont, storedTextSize } from "@/lib/display";
import { MoonIcon, SunIcon } from "./icons";

type Theme = "light" | "dark";

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem("theme");
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function systemTheme(): Theme {
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
}

/**
 * Re-applies the theme after React's dev remount resets <html> attributes, and follows OS changes
 * until the user picks a theme explicitly.
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    applyTheme(storedTheme() ?? systemTheme());
    applyTextSize(storedTextSize());
    forgetLegacyFont();
    const media = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (!storedTheme()) applyTheme(systemTheme());
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return null;
}

function choose(theme: Theme) {
  try {
    localStorage.setItem("theme", theme);
  } catch {}
  applyTheme(theme);
}

/** Active state comes from CSS (`dark:`), so server and client markup always match. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const segment =
    "grid size-11 place-items-center min-[600px]:size-7 rounded-md text-faint transition-colors hover:text-ink";
  return (
    <div
      role="group"
      aria-label="Colour theme"
      className={`inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5 ${className}`}
    >
      <button
        type="button"
        onClick={() => choose("light")}
        aria-label="Light theme"
        className={`${segment} bg-sunken text-ink shadow-sm dark:bg-transparent dark:text-faint dark:shadow-none`}
      >
        <SunIcon className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => choose("dark")}
        aria-label="Dark theme"
        className={`${segment} dark:bg-sunken dark:text-ink`}
      >
        <MoonIcon className="size-3.5" />
      </button>
    </div>
  );
}
