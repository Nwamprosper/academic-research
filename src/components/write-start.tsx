"use client";

import { useState } from "react";
import { sendEvent } from "@/lib/analytics/client";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { WRITE_COPY } from "@/lib/copy/write";
import { homeRouteFor, type WorkType } from "@/lib/work-types";
import { HelpHint } from "./help/help-hint";
import { BriefcaseIcon, CheckIcon } from "./icons";
import { HomeSearch } from "./home-search";
import { Button, Card, cx } from "./ui";

const W = WRITE_COPY;

const tile =
  "flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-left text-sm font-medium text-ink transition hover:border-accent/50 hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/**
 * Write tab: step 1 picks what to write (four families, the institution's own format, "Help me choose"),
 * step 2 is the start step with a brief card and the topic field. A dissertation is three taps from Home.
 */
export function WriteStart({ lockedTypes }: { lockedTypes: WorkType[] }) {
  const [type, setTypeState] = useState<WorkType | null>(null);
  const setType = (next: WorkType | null) => {
    if (next) sendEvent("write_type_chosen", { type: next });
    setTypeState(next);
  };
  const [helping, setHelping] = useState(false);

  if (type) {
    return (
      <div className="space-y-5">
        <p className="text-xs font-semibold text-faint">{W.stepOf(2, 2)}: {W.startStep}</p>
        <Card className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-faint">{W.brief.title}</p>
              <p className="mt-1 font-display text-[length:var(--text-h3)] font-semibold leading-[var(--text-h3-leading)] text-ink">
                {type === "institution-document" ? W.institution.label : WORK_TYPE_COPY.labels[type]}
              </p>
            </div>
            <Button variant="ghost" size="lg" onClick={() => setType(null)}>
              {W.brief.change}
            </Button>
          </div>
          <p className="text-sm text-muted">{W.brief[homeRouteFor(type)]}</p>
        </Card>
        <HomeSearch key={type} initialType={type} hideTypeSelect lockedTypes={lockedTypes} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-xs font-semibold text-faint">{W.stepOf(1, 2)}: {W.chooseStep}</p>

      {W.families.map((family) => (
        <section key={family.title} aria-labelledby={`family-${family.title}`}>
          <h2 id={`family-${family.title}`} className="mb-2 font-display text-[length:var(--text-h3)] font-semibold leading-[var(--text-h3-leading)] text-ink">
            {family.title}
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {family.types.map((t) => (
              <li key={t}>
                <button type="button" onClick={() => setType(t)} className={tile}>
                  <span>{WORK_TYPE_COPY.labels[t]}</span>
                  {lockedTypes.includes(t) && <span className="text-xs text-faint">{W.locked}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section aria-label={W.institution.label}>
        <button type="button" onClick={() => setType("institution-document")} className={cx(tile, "border-dashed")}>
          <span className="flex items-center gap-2.5">
            <BriefcaseIcon className="size-4 text-accent" />
            <span>
              <span className="block">{W.institution.label}</span>
              <span className="block text-xs font-normal text-muted">{W.institution.hint}</span>
            </span>
          </span>
        </button>
      </section>

      <section aria-label={W.helpMe.button}>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="lg" aria-expanded={helping} onClick={() => {
              if (!helping) sendEvent("help_me_choose_opened");
              setHelping((v) => !v);
            }}>
            {W.helpMe.button}
          </Button>
          <HelpHint slug="choose-writing-type" />
        </div>
        {helping && (
          <Card className="mt-3 space-y-2">
            <p className="text-sm text-muted">{W.helpMe.intro}</p>
            <ul className="space-y-2">
              {W.helpMe.options.map((o) => (
                <li key={o.ask}>
                  <button type="button" onClick={() => setType(o.type)} className={tile}>
                    <span>{o.ask}</span>
                    <CheckIcon className="size-4 shrink-0 text-faint" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
