"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { startResearchAction } from "@/lib/actions/search";
import { workTypeUpgradeMessage } from "@/lib/billing/locks";
import { initialFormState } from "@/lib/actions/state";
import { HOME_COPY } from "@/lib/copy";
import { COINS_COPY } from "@/lib/copy/coins";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import {
  HOME_SEARCH_EVENT,
  HOME_WORK_TYPE_EVENT,
  type HomeSearchDetail,
  type HomeWorkTypeDetail,
} from "@/lib/home-events";
import { homeInputFor } from "@/lib/home-input";
import { DEFAULT_WORK_TYPE, homeRouteFor, normaliseWorkType, WORK_TYPES, type WorkType } from "@/lib/work-types";
import { ArrowRightIcon, ChevronDownIcon, SearchIcon } from "./icons";
import { Loader } from "./loader";
import { SearchBusyNotice, useSearchRetry } from "./search-retry";
import { useUpgradePrompt } from "./upgrade-prompt";
import { useDictation } from "./use-dictation";
import { VoiceInputButton } from "./voice-input-button";

export function HomeSearch({
  lockedTypes = [],
}: {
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
  const retry = useSearchRetry(state, () => formRef.current?.requestSubmit());
  const busy = pending || retry.waiting;

  // Topic chips and quick actions on the dashboard. A topic always runs as a research search.
  useEffect(() => {
    function onSearch(event: Event) {
      const { query: text } = (event as CustomEvent<HomeSearchDetail>).detail;
      if (pending || !text) return;
      setWorkType((current) => (homeRouteFor(current) === "guided" ? DEFAULT_WORK_TYPE : current));
      setQuery(text);
      // Let React commit the new values before the form reads them.
      requestAnimationFrame(() => requestAnimationFrame(() => formRef.current?.requestSubmit()));
    }
    function onWorkType(event: Event) {
      const { workType: next } = (event as CustomEvent<HomeWorkTypeDetail>).detail;
      setWorkType(next);
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    }
    window.addEventListener(HOME_SEARCH_EVENT, onSearch);
    window.addEventListener(HOME_WORK_TYPE_EVENT, onWorkType);
    return () => {
      window.removeEventListener(HOME_SEARCH_EVENT, onSearch);
      window.removeEventListener(HOME_WORK_TYPE_EVENT, onWorkType);
    };
  }, [pending]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    dictation.accept();
    if (lockedTypes.includes(workType)) {
      event.preventDefault();
      openUpgrade({ reason: "NEED_UPGRADE", message: workTypeUpgradeMessage(workType) });
      return;
    }
    retry.markSubmit();
  }

  return (
    <div>
      <form
        id="home-search"
        ref={formRef}
        action={action}
        onSubmit={onSubmit}
        role="search"
        className="flex scroll-mt-24 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-soft transition focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10 sm:h-14 sm:flex-row sm:items-center"
      >
        <div className="relative shrink-0 border-b border-line sm:w-48 sm:border-b-0 sm:border-r">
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
            className="h-11 w-full cursor-pointer appearance-none truncate bg-transparent pl-4 pr-9 text-sm font-semibold text-ink transition-colors hover:bg-sunken/60 focus:outline-none focus-visible:bg-sunken disabled:opacity-70 sm:h-14"
          >
            {WORK_TYPES.map((type) => (
              <option key={type} value={type}>
                {lockedTypes.includes(type) ? WORK_TYPE_COPY.lockedOption(WORK_TYPE_COPY.labels[type]) : WORK_TYPE_COPY.labels[type]}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        </div>

        <div className="group flex h-14 min-w-0 flex-1 items-center gap-3 pl-4 pr-2">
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
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover active:scale-95 disabled:opacity-80 motion-reduce:active:scale-100"
            >
              {busy ? <Loader silent /> : input.submit}
            </button>
          ) : (
            <button
              type="submit"
              disabled={pending}
              aria-label={input.submit}
              title={input.submit}
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-sm transition hover:bg-accent-hover active:scale-95 disabled:opacity-80 motion-reduce:active:scale-100"
            >
              {busy ? <Loader silent /> : <ArrowRightIcon className="size-4.5" strokeWidth={2.2} />}
            </button>
          )}
        </div>
      </form>

      <div className="mt-3 min-h-6">
        <div aria-live="polite">
          {state.busy && (retry.waiting || retry.gaveUp) ? (
            <SearchBusyNotice waiting={retry.waiting} />
          ) : pending ? (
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
      </div>
    </div>
  );
}
