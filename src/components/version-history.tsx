"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { restoreVersionAction } from "@/lib/actions/versions";
import { ERROR_COPY } from "@/lib/copy/loading";
import { VERSIONS_COPY } from "@/lib/copy/versions";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { ClockIcon, LockIcon } from "./icons";
import { Loader } from "./loader";
import { buttonClass, cx } from "./ui";
import { useUpgradePrompt } from "./upgrade-prompt";

export type VersionRow = { id: string; reason: "rewrite" | "restore" | "correction"; chapter: string | null; when: string; words: number };

const C = VERSIONS_COPY;

/**
 * "Versions" on the output page (Pro): the text before each rewrite or restore, newest first, with View
 * (opens the version below the list) and Restore. Other plans see the section locked with an upgrade button.
 */
export function VersionHistory({
  projectId,
  outputId,
  basePath,
  versions,
  locked,
  limit,
  viewing,
}: {
  projectId: string;
  outputId: string;
  /** The page the list sits on; "?version=" is added to view one. */
  basePath: string;
  versions: VersionRow[];
  locked: boolean;
  limit: number;
  /** The version open below the list, if any. */
  viewing: string | null;
}) {
  const router = useRouter();
  const { openUpgrade } = useUpgradePrompt();
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const base = basePath;

  function restore(id: string) {
    if (pending || !window.confirm(C.restoreConfirm)) return;
    setBusyId(id);
    setNotice(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof restoreVersionAction>>;
      try {
        result = await restoreVersionAction(projectId, outputId, id);
      } catch (error) {
        console.error(error);
        setBusyId(null);
        setNotice({ text: ERROR_COPY.action, tone: "error" });
        return;
      }
      setBusyId(null);
      if (result.ok) {
        setNotice({ text: C.restored, tone: "info" });
        router.replace(base, { scroll: false });
        router.refresh();
      } else {
        setNotice({ text: result.message, tone: "error" });
        if (result.upgrade) openUpgrade({ reason: "NEED_UPGRADE", message: UPGRADE_COPY.friction.versions });
      }
    });
  }

  return (
    <section aria-labelledby="versions" className={cx("rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-8", locked && "bg-sunken/40")}>
      <div className="flex flex-wrap items-center gap-2">
        {locked ? <LockIcon className="size-4 text-faint" /> : <ClockIcon className="size-4 text-accent" />}
        <h2 id="versions" className={cx("text-xs font-semibold uppercase tracking-wide", locked ? "text-muted" : "text-accent-ink")}>
          {C.heading}
        </h2>
      </div>
      {locked ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-sm leading-relaxed text-muted">{C.lockedBody}</p>
          <button
            type="button"
            onClick={() => openUpgrade({ reason: "NEED_UPGRADE", message: UPGRADE_COPY.friction.versions })}
            className={buttonClass("secondary", "sm")}
          >
            {C.seePlans}
          </button>
        </div>
      ) : (
        <>
          <p className="mt-1 text-xs leading-relaxed text-muted">{versions.length ? C.intro(limit) : C.empty}</p>
          {versions.length > 0 && (
            <ul className="mt-3 divide-y divide-line">
              {versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="text-ink">
                      {C.reasons[v.reason]}
                      {v.chapter ? ` ${C.chapter(v.chapter)}` : ""}
                    </span>
                    <span className="block text-xs text-faint">
                      {v.when} · {C.words(v.words)}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <Link
                      href={viewing === v.id ? base : `${base}?version=${encodeURIComponent(v.id)}#version-view`}
                      scroll={false}
                      className="text-xs font-semibold text-accent hover:underline"
                    >
                      {viewing === v.id ? C.hide : C.view}
                    </Link>
                    <button
                      type="button"
                      onClick={() => restore(v.id)}
                      disabled={pending}
                      aria-busy={busyId === v.id}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline disabled:opacity-50"
                    >
                      {busyId === v.id && <Loader silent />}
                      {busyId === v.id ? C.restoring : C.restore}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {notice && (
        <p role="status" className={cx("mt-3 text-xs", notice.tone === "error" ? "text-danger" : "text-muted")}>
          {notice.text}
        </p>
      )}
    </section>
  );
}
