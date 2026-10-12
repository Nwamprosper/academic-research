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
import { DEFAULT_WORK_TYPE, homeRouteFor, normaliseWorkType, WORK_TYPE_MENU, type WorkType } from "@/lib/work-types";
import { ArrowRightIcon, ChevronDownIcon, SearchIcon } from "./icons";
import { Loader } from "./loader";
import { SearchBusyNotice, useSearchRetry } from "./search-retry";
import { useUpgradePrompt } from "./upgrade-prompt";
import { useDictation } from "./use-dictation";
import { VoiceInputButton } from "./voice-input-button";

export function HomeSearch({
  lockedTypes = [],
  initialType = DEFAULT_WORK_TYPE,
  hideTypeSelect = false,
}: {
  /** Guided work types the plan does not include: choosing Start opens the upgrade screen. */
  lockedTypes?: WorkType[];
  /** The work type the form starts with (the Write and Research pages pick it before showing the form). */
  initialType?: WorkType;
  /** The type is already chosen elsewhere: send it as a hidden field instead of showing the select. */
  hideTypeSelect?: boolean;
}) {
  const [state, action, pending] = useActionState(startResearchAction, initialFormState);
  const [query, setQuery] = useState("");
  const [workType, setWorkType] = useState<WorkType>(initialType);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { openUpgrade } = useUpgradePrompt();
  const input = homeInputFor(workType);
  const guided = homeRouteFor(workType) !== "search";
  const dictation = useDictation({ value: query, onChange: setQuery, maxLength: input.maxLength, inputRef });
  const retry = useSearchRetry(state, () => formRef.current?.requestSubmit());
  const busy = pending || retry.waiting;

  // Topic chips and quick actions on the dashboard. A topic always runs as a research search.
  useEffect(() => {
    function onSearch(event: Event) {
      const { query: text } = (event as CustomEvent<HomeSearchDetail>).detail;
      if (busy || !text) return;
      setWorkType((current) => (homeRouteFor(current) !== "search" ? DEFAULT_WORK_TYPE : current));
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
  }, [busy]);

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
        className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-soft transition focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10 sm:flex sm:h-14 sm:flex-row sm:items-center sm:gap-0 sm:overflow-hidden sm:p-0"
      >
        {hideTypeSelect && <input type="hidden" name="workType" value={workType} />}
        {!hideTypeSelect && (
        <div className="relative order-2 min-w-0 sm:order-1 sm:w-48 sm:shrink-0 sm:border-r sm:border-line">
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
            className="h-12 w-full cursor-pointer appearance-none truncate rounded-xl border border-line bg-transparent pl-4 pr-9 text-[0.9375rem] font-medium text-ink transition-colors hover:bg-sunken/60 focus:outline-none focus-visible:bg-sunken disabled:opacity-70 sm:h-14 sm:rounded-none sm:border-0 sm:text-sm sm:font-semibold"
          >
            {WORK_TYPE_MENU.map((type) => (
              <option key={type} value={type}>
                {lockedTypes.includes(type) ? WORK_TYPE_COPY.lockedOption(WORK_TYPE_COPY.labels[type]) : WORK_TYPE_COPY.labels[type]}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        </div>
        )}

        <div className="group order-1 col-span-2 flex h-14 min-w-0 items-center gap-3 rounded-xl bg-sunken/70 pl-4 pr-2 sm:order-2 sm:col-span-1 sm:flex-1 sm:rounded-none sm:bg-transparent">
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
        </div>
        {guided ? (
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className="order-3 inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent shadow-sm transition hover:bg-accent-hover active:scale-95 disabled:opacity-80 motion-reduce:active:scale-100 sm:mr-2 sm:h-10 sm:px-4"
          >
            {busy ? <Loader silent /> : input.submit}
          </button>
        ) : (
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            aria-label={input.submit}
            title={input.submit}
            className="order-3 grid h-12 w-16 shrink-0 place-items-center rounded-xl bg-accent text-on-accent shadow-sm transition hover:bg-accent-hover active:scale-95 disabled:opacity-80 motion-reduce:active:scale-100 sm:mr-2 sm:size-10"
          >
            {busy ? <Loader silent /> : <ArrowRightIcon className="size-5 sm:size-4.5" strokeWidth={2.2} />}
          </button>
        )}
      </form>

      <div className="mt-3 sm:min-h-6">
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
