"use client";

import { Suspense, use, useActionState, useRef, useState } from "react";
import { EMPTY_FILTERS, hasFilters, type SearchFilters } from "@/lib/academic/filters";
import type { TrendingGroup } from "@/lib/academic/trending";
import { startResearchAction } from "@/lib/actions/search";
import { initialFormState } from "@/lib/actions/state";
import { HOME_COPY } from "@/lib/copy";
import { ArrowRightIcon, SearchIcon } from "./icons";
import { ActiveFilterChips, FiltersDropdown } from "./search-filters";
import { TrendingMarquee } from "./trending-marquee";
import { Loader } from "./loader";
import { useDictation } from "./use-dictation";
import { VoiceInputButton } from "./voice-input-button";

export function HomeSearch({ trending }: { trending: Promise<TrendingGroup[]> }) {
  const [state, action, pending] = useActionState(startResearchAction, initialFormState);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<SearchFilters>(EMPTY_FILTERS);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dictation = useDictation({ value: query, onChange: setQuery, maxLength: 300, inputRef });

  function runTopic(text: string) {
    setQuery(text);
    // Let React commit the new value before the form reads it.
    requestAnimationFrame(() => formRef.current?.requestSubmit());
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <form ref={formRef} action={action} onSubmit={dictation.accept} role="search" className="min-w-0 flex-1">
          <input type="hidden" name="filters" value={hasFilters(filters) ? JSON.stringify(filters) : ""} />
          <div className="group flex h-14 items-center gap-3 rounded-full border border-line bg-surface pl-5 pr-2 shadow-soft transition focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10">
            <SearchIcon className="size-4.5 shrink-0 text-faint" />
            <input
              ref={inputRef}
              name="query"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={HOME_COPY.placeholder}
              aria-label={HOME_COPY.searchLabel}
              autoComplete="off"
              autoFocus
              required
              minLength={3}
              maxLength={300}
              disabled={pending}
              readOnly={dictation.listening}
              className="h-full min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink placeholder:text-faint focus:outline-none disabled:opacity-70"
            />
            <VoiceInputButton dictation={dictation} disabled={pending} className="-mr-1" />
            <button
              type="submit"
              disabled={pending}
              aria-label={HOME_COPY.submit}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover disabled:opacity-80"
            >
              {pending ? <Loader silent /> : <ArrowRightIcon className="size-4.5" strokeWidth={2.2} />}
            </button>
          </div>
        </form>
        <FiltersDropdown value={filters} onApply={setFilters} />
      </div>

      {hasFilters(filters) && (
        <div className="mt-3">
          <ActiveFilterChips filters={filters} onRemove={setFilters} onClear={() => setFilters(EMPTY_FILTERS)} />
        </div>
      )}

      <div className="mt-4 min-h-8">
        <div aria-live="polite">
          {pending ? (
            <p className="flex items-center justify-center gap-2 text-sm text-muted">
              <Loader silent className="text-accent" />
              {HOME_COPY.searching}
            </p>
          ) : state.error ? (
            <p className="text-center text-sm text-danger" role="alert">{state.error}</p>
          ) : null}
        </div>
        {!pending && !state.error && (
          <Suspense fallback={null}>
            <TrendingSection groups={trending} onPick={runTopic} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

/** Hidden entirely when OpenAlex returned nothing, so nothing is ever labelled trending without data. */
function TrendingSection({ groups, onPick }: { groups: Promise<TrendingGroup[]>; onPick: (query: string) => void }) {
  const list = use(groups);
  if (list.length === 0) return null;
  return <TrendingMarquee groups={list} onPick={onPick} />;
}
