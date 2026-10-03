"use client";

import type { ComponentProps } from "react";
import { requestHomeSearch } from "@/lib/home-events";

/** Runs `query` through the home search bar above the dashboard. */
export function TopicSearchButton({ query, ...props }: { query: string } & Omit<ComponentProps<"button">, "onClick" | "type">) {
  return <button type="button" onClick={() => requestHomeSearch(query)} {...props} />;
}
