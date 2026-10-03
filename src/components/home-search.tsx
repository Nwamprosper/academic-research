"use client";

import Link from "next/link";
import { Suspense, use, useActionState, useRef, useState, type FormEvent } from "react";
import type { TrendingGroup } from "@/lib/academic/trending";
import { startResearchAction } from "@/lib/actions/search";
import { initialFormState } from "@/lib/actions/state";
import { HOME_COPY } from "@/lib/copy";
import { COINS_COPY } from "@/lib/copy/coins";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { homeInputFor } from "@/lib/home-input";
import { DEFAULT_WORK_TYPE, homeRouteFor, normaliseWorkType, WORK_TYPES, type WorkType } from "@/lib/work-types";
import { ArrowRightIcon, ChevronDownIcon, SearchIcon } from "./icons";
import { TrendingMarquee } from "./trending-marquee";
import { Loader } from "./loader";
import { useUpgradePrompt } from "./upgrade-prompt";
import { useDictation } from "./use-dictation";
import { VoiceInputButton } from "./voice-input-button";

export function HomeSearch({
  trending,
  lockedTypes = [],
}: {
  trending: Promise<TrendingGroup[]>;
  /** Guided work types the plan does not include: choosing Start opens the upgrade screen. */
  lockedTypes?: WorkType[];
}) {
  const [state, action, pending] = useActionState(startResearchAction, initialFormState);
  const [query, setQuery] = useState("");
  const [workType, setWorkType] = useState<WorkType>(DEFAULT_WORK_TYPE);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { openUpgrade } = useUpgradePrompt();
  const input = homeInputFor(workType);
  const guided = homeRouteFor(workType) === "guided";
  const dictation = useDictation({ value: query, onChange: setQuery, maxLength: input.maxLength, inputRef });

  function runTopic(text: string) {
    setQuery(text);
    // Let React commit the new value before the form reads it.
    requestAnimationFrame(() => formRef.current?.requestSubmit());
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    dictation.accept();
    if (lockedTypes.includes(workType)) {
      event.preventDefault();
      openUpgrade({ reason: "NEED_UPGRADE" });
    }
  }

  return (
    <div>
      <form ref={formRef} action={action} onSubmit={onSubmit} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative shrink-0 sm:w-52">
          <label htmlFor="home-work-type" className="sr-only">
            {WORK_TYPE_COPY.label}
          </label>
          <select
            id="home-work-type"
            name="workType"
            value={workType}
            onChange={(e) => setWorkType(normaliseWorkType(e.target.value))}
            disabled={pending}
            title={WORK_TYPE_COPY.label}
            className="h-12 w-full cursor-pointer appearance-none truncate rounded-full border border-line bg-surface pl-4 pr-9 text-sm font-medium text-ink shadow-soft transition focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent/10 disabled:opacity-70 sm:h-14"
          >
            {WORK_TYPES.map((type) => (
              <option key={type} value={type}>
                {WORK_TYPE_COPY.labels[type]}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        </div>

        <div className="group flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full border border-line bg-surface pl-5 pr-2 shadow-soft transition focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10">
          <SearchIcon className="size-4.5 shrink-0 text-faint" />
          <input
            ref={inputRef}
            name="query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={input.placeholder}
            aria-label={input.label}
            autoComplete="off"
            autoFocus
            required={input.required}
            minLength={input.minLength || undefined}
            maxLength={input.maxLength}
            disabled={pending}
            readOnly={dictation.listening}
            className="h-full min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink placeholder:text-faint focus:outline-none disabled:opacity-70"
          />
          <VoiceInputButton dictation={dictation} disabled={pending} className="-mr-1" />
          {guided ? (
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-80"
            >
              {pending ? <Loader silent /> : input.submit}
            </button>
          ) : (
            <button
              type="submit"
              disabled={pending}
              aria-label={input.submit}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover disabled:opacity-80"
            >
              {pending ? <Loader silent /> : <ArrowRightIcon className="size-4.5" strokeWidth={2.2} />}
            </button>
          )}
        </div>
      </form>

      <div className="mt-4 min-h-8">
        <div aria-live="polite">
          {pending ? (
            <p className="flex items-center justify-center gap-2 text-sm text-muted">
              <Loader silent className="text-accent" />
              {guided ? WORK_TYPE_COPY.starting : HOME_COPY.searching}
            </p>
          ) : state.error ? (
            <p className="text-center text-sm text-danger" role="alert">
              {state.error}
              {state.upgradeHref && (
                <>
                  {" "}
                  <Link href={state.upgradeHref} className="font-semibold text-accent-ink underline-offset-2 hover:underline">
                    {COINS_COPY.upgradeLink}
                  </Link>
                </>
              )}
            </p>
          ) : null}
        </div>
        {!pending && !state.error && !guided && (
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
