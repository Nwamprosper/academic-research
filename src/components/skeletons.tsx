import { LOADING_COPY } from "@/lib/copy/loading";
import { LoadingLine, PageLoader, Skeleton } from "./loader";

const PAGE = LOADING_COPY.pages;

export function HomeSkeleton() {
  return (
    <PageLoader label={PAGE.home} className="pb-16">
      <div className="mx-auto w-full max-w-2xl px-4 pt-[7vh] sm:px-6 sm:pt-[9vh]">
        <Skeleton className="mx-auto h-9 w-3/4 sm:h-11" />
        <Skeleton className="mx-auto mt-3 h-5 w-1/2" />
        <Skeleton className="mt-8 h-14 rounded-full" />
        <div className="mt-3 flex min-h-6 justify-center">
          <LoadingLine label={PAGE.home} />
        </div>
      </div>
      <div className="mx-auto mt-4 grid w-full max-w-6xl grid-cols-1 gap-4 px-4 sm:px-6 md:grid-cols-2 xl:grid-cols-4 xl:gap-5">
        {["xl:col-span-2", "xl:col-span-2", "md:col-span-2 xl:col-span-3", "md:col-span-2 xl:col-span-1"].map((span) => (
          <div key={span} className={`rounded-2xl border border-line bg-surface p-5 sm:p-6 ${span}`}>
            <div className="flex items-center gap-3">
              <Skeleton className="size-9 rounded-xl" />
              <Skeleton className="h-4 w-1/3" />
            </div>
            <Skeleton className="mt-5 h-4 w-5/6" />
            <Skeleton className="mt-2 h-3 w-1/3" />
            <Skeleton className="mt-4 h-4 w-2/3" />
            <Skeleton className="mt-2 h-3 w-1/4" />
          </div>
        ))}
      </div>
    </PageLoader>
  );
}

function PaperCardSkeleton() {
  return (
    <div className="flex gap-3 rounded-2xl border-2 border-line bg-surface p-4 sm:gap-4">
      <Skeleton className="size-5 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="mt-2 h-4 w-2/3" />
        <Skeleton className="mt-3 h-3 w-1/2" />
        <div className="mt-3 flex gap-2">
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </div>
    </div>
  );
}

/** The Selected and Documents cards of the project page's side column. */
function SideCardSkeleton({ rows, meter = false }: { rows: number; meter?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-3 w-12" />
      </div>
      {meter && (
        <>
          <Skeleton className="mt-3 h-2 rounded-full" />
          <Skeleton className="mt-2 h-3 w-4/5" />
        </>
      )}
      <div className="mt-3 hidden space-y-1 @4xl:block">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="rounded-xl px-3 py-2.5 ring-1 ring-line">
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="mt-2 h-2.5 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProjectSkeleton() {
  return (
    <PageLoader label={PAGE.project} className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6 lg:px-10">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-3xl flex-1">
          <Skeleton className="h-8 w-2/3 max-w-xl sm:h-9" />
          <LoadingLine label={PAGE.project} className="mt-3" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-20 rounded-full" />
          <Skeleton className="size-9" />
        </div>
      </div>
      <div className="@container mt-6">
        <div className="mb-6 flex items-center gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-2">
              {i > 0 && <span className="h-px w-5 bg-line-strong sm:w-8" />}
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className="h-3.5 w-16 sm:w-20" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <div className="mb-3 flex items-center gap-2 py-2">
              <Skeleton className="h-9 w-24 rounded-full" />
              <Skeleton className="h-9 w-36 rounded-full" />
              <Skeleton className="ml-auto h-8 w-28 rounded-full" />
            </div>
            <div className="space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <PaperCardSkeleton key={i} />
              ))}
            </div>
          </div>
          <div className="space-y-5">
            <SideCardSkeleton rows={3} meter />
            <SideCardSkeleton rows={2} />
          </div>
        </div>
      </div>
    </PageLoader>
  );
}

export function OutputSkeleton() {
  return (
    <PageLoader label={PAGE.output} className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-5 h-8 w-3/4 sm:h-9" />
      <LoadingLine label={PAGE.output} className="mt-3" />
      <div className="mt-6 rounded-2xl border border-line bg-surface shadow-soft">
        <div className="border-b border-line px-5 py-3 sm:px-8">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="mt-2 h-3 w-2/3" />
        </div>
        <div className="space-y-2.5 px-5 py-6 sm:px-8">
          <Skeleton className="h-5 w-1/3" />
          {["w-full", "w-full", "w-11/12", "w-full", "w-3/4"].map((w, i) => (
            <Skeleton key={i} className={`h-3.5 ${w}`} />
          ))}
          <Skeleton className="mt-4 h-5 w-1/4" />
          {["w-full", "w-10/12", "w-full", "w-2/3"].map((w, i) => (
            <Skeleton key={i} className={`h-3.5 ${w}`} />
          ))}
        </div>
      </div>
    </PageLoader>
  );
}

export function PaperSkeleton() {
  return (
    <PageLoader
      label={PAGE.paper}
      className="mx-auto grid w-full max-w-6xl gap-12 px-4 pb-16 pt-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:px-10"
    >
      <div className="min-w-0 max-w-3xl">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-5 h-8 w-11/12 sm:h-9" />
        <Skeleton className="mt-2 h-8 w-2/3 sm:h-9" />
        <Skeleton className="mt-4 h-3.5 w-3/4" />
        <LoadingLine label={PAGE.paper} className="mt-4" />
        <div className="mt-8 grid grid-cols-[8rem_1fr] gap-x-4 gap-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="contents">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          ))}
        </div>
        <Skeleton className="mt-10 h-4 w-20" />
        <div className="mt-3 space-y-2.5">
          {["w-full", "w-full", "w-11/12", "w-full", "w-2/3"].map((w, i) => (
            <Skeleton key={i} className={`h-3.5 ${w}`} />
          ))}
        </div>
      </div>
      <div className="lg:pt-10">
        <Skeleton className="h-4 w-32" />
        <div className="mt-3 space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-11 rounded-xl" />
          ))}
        </div>
      </div>
    </PageLoader>
  );
}

export function AccountSkeleton() {
  return (
    <PageLoader label={PAGE.account} className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <Skeleton className="h-8 w-40 sm:h-9" />
      <LoadingLine label={PAGE.account} className="mt-3" />
      <div className="mt-6 divide-y divide-line rounded-2xl border border-line bg-surface shadow-soft">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="grid grid-cols-[8rem_1fr] items-center gap-4 px-5 py-4">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-3.5 w-1/2" />
          </div>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl bg-sunken/70 px-4 py-4">
            <Skeleton className="h-7 w-10 bg-surface" />
            <Skeleton className="mt-2 h-3 w-16 bg-surface" />
          </div>
        ))}
      </div>
    </PageLoader>
  );
}

/** A title and a few rows: the shape of the Write, Research and Projects tabs. */
export function ListSkeleton({ label }: { label: string }) {
  return (
    <PageLoader label={label} className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <Skeleton className="h-8 w-40 sm:h-9" />
      <LoadingLine label={label} className="mt-3" />
      <div className="mt-6 space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-xl" />
        ))}
      </div>
    </PageLoader>
  );
}
