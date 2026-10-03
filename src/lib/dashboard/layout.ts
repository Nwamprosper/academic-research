/**
 * Dashboard card order and grid spans. The DOM order is the phone/tablet order; `xlOrder` rearranges the
 * cards into the bento grid from `xl` (1 column → 2 from `md` → 4 from `xl`). Class names are written out in
 * full so Tailwind finds them.
 */
export type DashboardCardId = "since-visit" | "recent" | "trending" | "popular" | "emerging" | "quick";

export type DashboardCardLayout = { id: DashboardCardId; className: string };

const SIGNED_IN: DashboardCardLayout[] = [
  { id: "since-visit", className: "md:col-span-1 xl:col-span-2 xl:order-1" },
  { id: "recent", className: "md:col-span-1 xl:col-span-2 xl:order-5" },
  { id: "trending", className: "md:col-span-1 xl:col-span-2 xl:order-2" },
  { id: "popular", className: "md:col-span-1 xl:col-span-2 xl:order-6" },
  { id: "emerging", className: "md:col-span-2 xl:col-span-3 xl:order-3" },
  { id: "quick", className: "md:col-span-2 xl:col-span-1 xl:order-4" },
];

const SIGNED_OUT: DashboardCardLayout[] = [
  { id: "trending", className: "md:col-span-1 xl:col-span-2" },
  { id: "emerging", className: "md:col-span-1 xl:col-span-2" },
];

export function dashboardLayout(signedIn: boolean): DashboardCardLayout[] {
  return signedIn ? SIGNED_IN : SIGNED_OUT;
}

/** Index of each card in the visual (xl) order, used to stagger the entrance animation. */
export function enterIndex(layout: DashboardCardLayout[], id: DashboardCardId) {
  const order = (card: DashboardCardLayout) => Number(/xl:order-(\d+)/.exec(card.className)?.[1] ?? layout.indexOf(card) + 1);
  const sorted = [...layout].sort((a, b) => order(a) - order(b));
  return Math.max(0, sorted.findIndex((card) => card.id === id));
}
