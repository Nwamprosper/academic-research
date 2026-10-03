"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { WELCOME_COPY } from "@/lib/copy/welcome";
import { chooseWelcome, rememberPrompt } from "@/lib/welcome";

const noopSubscribe = () => () => {};

/**
 * Time-of-day greeting with a rotating prompt. The server renders an invisible placeholder of the same
 * shape, so the local-time greeting appears without a hydration mismatch or moving the search bar.
 */
export function HomeGreeting({ name, recentTopic }: { name: string | null; recentTopic: string | null }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  // Initialised on the client only: it is not rendered until `mounted`, so hydration never compares it.
  const [welcome] = useState(() => (typeof window === "undefined" ? null : chooseWelcome(name, recentTopic)));

  useEffect(() => {
    if (welcome) rememberPrompt(welcome.prompt.id);
  }, [welcome]);

  const ready = mounted && welcome !== null;

  return (
    <div className="text-center">
      <h1
        className={`flex min-h-[2lh] flex-col justify-end text-balance text-3xl font-bold tracking-tight text-ink sm:block sm:min-h-0 sm:text-[2.5rem] sm:leading-tight ${
          ready ? "animate-fade-up" : "invisible"
        }`}
        style={ready ? { animationDuration: "520ms" } : undefined}
      >
        <span>{ready ? welcome.greeting : WELCOME_COPY.placeholder(name)}</span>
      </h1>
      <p
        className={`mt-3 min-h-[2lh] text-balance text-lg text-muted sm:text-xl ${
          ready ? "animate-fade-up" : "invisible"
        }`}
        style={ready ? { animationDuration: "520ms", animationDelay: "120ms" } : undefined}
      >
        {ready ? welcome.prompt.text : WELCOME_COPY.prompts[0]}
      </p>
    </div>
  );
}
