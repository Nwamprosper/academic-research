import { redirect } from "next/navigation";
import { PRICING_HREF } from "@/lib/billing/links";

export default function PlansPage() {
  redirect(PRICING_HREF);
}
