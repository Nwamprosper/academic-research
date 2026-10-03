import { getWalletSummary } from "@/lib/billing/gate";
import { OUTPUT_COPY } from "@/lib/copy";
import { getCurrentUser } from "@/lib/session";

/** The signed-in user's coins (balances, refill times, last transactions) for the coin meter. */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: OUTPUT_COPY.errors.unauthorised }, { status: 401 });
  const wallet = await getWalletSummary(user.id);
  return Response.json(wallet, { headers: { "cache-control": "no-store" } });
}
