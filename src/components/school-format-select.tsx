"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { setSchoolFormatAction } from "@/lib/actions/school-format";
import { ERROR_COPY } from "@/lib/copy/loading";
import { ChevronDownIcon } from "./icons";
import { Loader } from "./loader";
import { cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const COPY = {
  label: "Paper format",
  placeholder: "Format",
  unizik: "Unizik",
  default: "Default",
  confirm: "Changing the format needs the paper to be rebuilt. Your existing paper stays as it is, and you will write a new one in the new format. Continue?",
};

/** Seminar paper, research project and I.T. report: "Unizik" or "Default". Nothing is preselected; the choice is saved on the project. */
export function SchoolFormatSelect({ projectId, value, itReport = false }: { projectId: string; value: string | null; itReport?: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState(value ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useSafeTransition();

  function change(choice: string) {
    const next = choice === "unizik" ? "unizik" : "default";
    const previous = current;
    setCurrent(choice);
    setError(null);
    startTransition(
      async () => {
        let result = await setSchoolFormatAction(projectId, next);
        if (!result.ok && result.needsConfirm) {
          if (!window.confirm(COPY.confirm)) {
            setCurrent(previous);
            return;
          }
          result = await setSchoolFormatAction(projectId, next, true);
        }
        if (!result.ok) {
          setCurrent(previous);
          setError(result.message);
        } else if (result.rebuild) {
          router.push(itReport ? `/projects/${projectId}` : `/projects/${projectId}/documents/new`);
        }
      },
      () => {
        setCurrent(previous);
        setError(ERROR_COPY.action);
      },
    );
  }

  return (
    <div className="relative flex items-center gap-1.5">
      <label htmlFor="project-school-format" className="sr-only">
        {COPY.label}
      </label>
      <div className="relative">
        <select
          id="project-school-format"
          value={current}
          onChange={(e) => change(e.target.value)}
          disabled={pending}
          title={COPY.label}
          aria-describedby={error ? "project-school-format-error" : undefined}
          className={cx(
            "h-9 max-w-[10rem] appearance-none truncate rounded-lg border border-line bg-surface pl-3 pr-8 text-sm text-ink transition-colors",
            "hover:border-line-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-60",
          )}
        >
          <option value="" disabled>
            {COPY.placeholder}
          </option>
          <option value="unizik">{COPY.unizik}</option>
          <option value="default">{COPY.default}</option>
        </select>
        <span className="pointer-events-none absolute inset-y-0 right-2.5 grid place-items-center text-faint">
          {pending ? <Loader silent className="text-xs" /> : <ChevronDownIcon className="size-4" />}
        </span>
      </div>
      {error && (
        <p id="project-school-format-error" role="alert" className="absolute right-0 top-full z-10 mt-1 w-56 rounded-lg bg-danger-bg px-2.5 py-1.5 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
