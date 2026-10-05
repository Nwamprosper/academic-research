"use client";

import { useSyncExternalStore } from "react";
import { firstName, greetingFor, timeOfDay } from "@/lib/welcome";

const noopSubscribe = () => () => {};

/** Phone-only greeting in the top bar of the home page; local time, so it renders after hydration. */
export function HeaderGreeting({ name }: { name: string | null }) {
  const greeting = useSyncExternalStore(
    noopSubscribe,
    () => greetingFor(firstName(name), timeOfDay(new Date().getHours())),
    () => null,
  );
  return (
    <p aria-hidden="true" className="min-w-0 truncate text-lg font-semibold tracking-tight text-ink sm:hidden">
      {greeting ?? ""}
    </p>
  );
}
