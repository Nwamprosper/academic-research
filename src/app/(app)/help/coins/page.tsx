import { TopicPage } from "@/components/help/topic-page";
import { getActionCosts } from "@/lib/billing/config";
import { COINS_COPY } from "@/lib/copy/coins";
import { HELP_COPY } from "@/lib/copy/help";

export const metadata = { title: HELP_COPY.coinsTitle };

export default async function HelpCoinsPage() {
  const labels = COINS_COPY.actionLabels as Record<string, string>;
  const costs = Object.entries(await getActionCosts()).filter(([action, coins]) => coins > 0 && labels[action]);
  return (
    <TopicPage title={HELP_COPY.coinsTitle} body={HELP_COPY.coinsBody} categories={["coins", "billing", "referrals"]}>
      {costs.length > 0 && (
        <div className="mb-8 overflow-hidden rounded-xl border border-line bg-surface">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {costs.map(([action, coins]) => (
                <tr key={action}>
                  <td className="px-4 py-2 text-ink">{labels[action]}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted">{coins.toLocaleString("en-GB")} coins</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </TopicPage>
  );
}
