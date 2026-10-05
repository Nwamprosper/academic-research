"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader } from "@/components/loader";
import { buttonClass } from "@/components/ui";
import { ERROR_COPY } from "@/lib/copy/loading";

export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    console.error(error);
  }, [error]);

  function tryAgain() {
    if (retrying) return;
    setRetrying(true);
    retry();
    window.setTimeout(() => setRetrying(false), 1500);
  }

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 pt-[12vh] text-center">
      <h1 className="text-xl font-semibold tracking-tight text-ink">{ERROR_COPY.title}</h1>
      <p className="mt-2 text-sm text-muted">{ERROR_COPY.body}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={tryAgain} disabled={retrying} aria-busy={retrying} className={buttonClass("primary")}>
          {retrying ? <Loader label={ERROR_COPY.retrying} showLabel /> : ERROR_COPY.retry}
        </button>
        <Link href="/" className={buttonClass("secondary")}>
          {ERROR_COPY.home}
        </Link>
      </div>
    </div>
  );
}
