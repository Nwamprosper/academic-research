"use client";

import { useRef, useState } from "react";
import { SearchIcon } from "@/components/icons";
import { Button } from "@/components/ui";
import { useDictation } from "@/components/use-dictation";
import { VoiceInputButton } from "@/components/voice-input-button";
import { HELP_COPY } from "@/lib/copy/help";

const H = HELP_COPY.hero;

export function HelpSearch({ initial = "" }: { initial?: string }) {
  const [query, setQuery] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  const dictation = useDictation({ value: query, onChange: setQuery, maxLength: 120, inputRef });

  return (
    <form method="get" action="/help" role="search" className="flex w-full items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <input
          ref={inputRef}
          name="q"
          type="search"
          value={query}
          maxLength={120}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={H.search}
          aria-label={H.search}
          className="h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
        />
      </div>
      <VoiceInputButton dictation={dictation} />
      <Button type="submit" className="h-11">
        {H.searchButton}
      </Button>
    </form>
  );
}
