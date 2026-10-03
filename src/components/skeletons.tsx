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

function PaperRowSkeleton() {
  return (
    <div className="flex gap-4 py-6">
      <div className="min-w-0 flex-1">
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="mt-2 h-4 w-2/3" />
        <Skeleton className="mt-3 h-3 w-1/2" />
        <Skeleton className="mt-3 h-3 w-1/3" />
        <Skeleton className="mt-4 h-3 w-full" />
        <Skeleton className="mt-2 h-3 w-full" />
        <Skeleton className="mt-2 h-3 w-4/5" />
      </div>
      <Skeleton className="size-9 shrink-0 rounded-full" />
    </div>
  );
}

export function ProjectSkeleton() {
  return (
    <PageLoader label={PAGE.project} className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6 lg:px-10">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0 flex-1">
          <Skeleton className="h-8 w-2/3 max-w-xl sm:h-9" />
          <LoadingLine label={PAGE.project} className="mt-3" />
        </div>
        <div className="flex gap-1">
          <Skeleton className="h-9 w-20" />
          <Skeleton className="size-9" />
        </div>
      </div>
      <div className="@container mt-6">
        <div className="grid gap-10 @4xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="divide-y divide-line border-t border-line">
            {[0, 1, 2, 3].map((i) => (
              <PaperRowSkeleton key={i} />
            ))}
          </div>
          <div className="hidden @4xl:block">
            <Skeleton className="h-4 w-32" />
            <div className="mt-3 space-y-1 rounded-2xl bg-sunken/60 p-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-xl bg-surface px-3 py-2.5 ring-1 ring-line">
                  <Skeleton className="h-3 w-11/12" />
                  <Skeleton className="mt-2 h-2.5 w-1/2" />
                </div>
              ))}
            </div>
            <Skeleton className="mt-6 h-4 w-24" />
            <Skeleton className="mt-3 h-24 rounded-2xl" />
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
