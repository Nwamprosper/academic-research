"use client";

import { Suspense, use, useActionState, useRef, useState } from "react";
import type { TrendingTopic } from "@/lib/academic/trending";
import { startResearchAction } from "@/lib/actions/search";
import { initialFormState } from "@/lib/actions/state";
import { HOME_COPY } from "@/lib/copy";
import { ArrowRightIcon, SearchIcon, TrendingIcon } from "./icons";
import { Spinner } from "./ui";

export function HomeSearch({ trending }: { trending: Promise<TrendingTopic[]> }) {
  const [state, action, pending] = useActionState(startResearchAction, initialFormState);
  const [query, setQuery] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  function runTopic(text: string) {
    setQuery(text);
    // Let React commit the new value before the form reads it.
    requestAnimationFrame(() => formRef.current?.requestSubmit());
  }

  return (
    <div>
      <form ref={formRef} action={action} role="search">
        <div className="group flex h-14 items-center gap-3 rounded-full border border-line bg-surface pl-5 pr-2 shadow-soft transition focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10">
          <SearchIcon className="size-4.5 shrink-0 text-faint" />
          <input
            name="query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={HOME_COPY.placeholder}
            aria-label="Research topic"
            autoComplete="off"
            autoFocus
            required
            minLength={3}
            maxLength={300}
            disabled={pending}
            className="h-full min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink placeholder:text-faint focus:outline-none disabled:opacity-70"
          />
          <button
            type="submit"
            disabled={pending}
            aria-label="Search"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover disabled:opacity-80"
          >
            {pending ? <Spinner className="size-4" /> : <ArrowRightIcon className="size-4.5" strokeWidth={2.2} />}
          </button>
        </div>
      </form>

      <div className="mt-4 min-h-8" aria-live="polite">
        {pending ? (
          <p className="text-center text-sm text-muted">{HOME_COPY.searching}</p>
        ) : state.error ? (
          <p className="text-center text-sm text-danger" role="alert">{state.error}</p>
        ) : (
          <Suspense fallback={null}>
            <TrendingChips topics={trending} onPick={runTopic} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

/** Hidden entirely when OpenAlex returned nothing, so nothing is ever labelled trending without data. */
function TrendingChips({ topics, onPick }: { topics: Promise<TrendingTopic[]>; onPick: (query: string) => void }) {
  const list = use(topics);
  if (list.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <span className="inline-flex items-center gap-1 pr-1 text-xs font-semibold text-accent-ink">
        <TrendingIcon className="size-3.5" strokeWidth={2.2} />
        {HOME_COPY.trendingLabel}
      </span>
      {list.map((topic) => (
        <button
          key={topic.query}
          type="button"
          onClick={() => onPick(topic.query)}
          title={`${topic.query} · ${HOME_COPY.trendingHint(topic.works)}`}
          className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          {topic.label}
        </button>
      ))}
    </div>
  );
}
