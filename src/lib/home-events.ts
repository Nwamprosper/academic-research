import type { WorkType } from "@/lib/work-types";

/** Dashboard cards ask the home search (a separate client tree) to run a topic or switch work type. */
export const HOME_SEARCH_EVENT = "home:search";
export const HOME_WORK_TYPE_EVENT = "home:work-type";

export type HomeSearchDetail = { query: string };
export type HomeWorkTypeDetail = { workType: WorkType };

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function scrollToSearch() {
  const form = document.getElementById("home-search");
  form?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
}

export function requestHomeSearch(query: string) {
  scrollToSearch();
  window.dispatchEvent(new CustomEvent<HomeSearchDetail>(HOME_SEARCH_EVENT, { detail: { query } }));
}

export function requestHomeWorkType(workType: WorkType) {
  scrollToSearch();
  window.dispatchEvent(new CustomEvent<HomeWorkTypeDetail>(HOME_WORK_TYPE_EVENT, { detail: { workType } }));
}
