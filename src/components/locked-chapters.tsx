"use client";

import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { LockIcon } from "./icons";
import { Button } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

/** Chapters a Free-plan preview leaves out: listed greyed with a lock, and one upgrade button. */
export function LockedChapters({ title, body, chapters }: { title: string; body: string; chapters: string[] }) {
  const { openUpgrade } = useUpgradePrompt();
  if (!chapters.length) return null;
  return (
    <section aria-labelledby="locked-chapters" className="rounded-2xl border border-dashed border-line-strong bg-sunken/40 p-5 sm:p-8">
      <h2 id="locked-chapters" className="flex items-center gap-2 text-sm font-semibold text-ink">
        <LockIcon className="size-4 text-faint" />
        {title}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
      <ol className="mt-4 space-y-2">
        {chapters.map((chapter) => (
          <li key={chapter} className="flex items-center gap-2 text-sm text-faint">
            <LockIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{chapter}</span>
            <span className="sr-only">({UPGRADE_COPY.lockedChapter})</span>
          </li>
        ))}
      </ol>
      <div className="mt-4">
        <Button type="button" size="sm" onClick={() => openUpgrade({ reason: "NEED_UPGRADE", message: UPGRADE_COPY.friction.previewChapters })}>
          {UPGRADE_COPY.upgrade}
        </Button>
      </div>
    </section>
  );
}
