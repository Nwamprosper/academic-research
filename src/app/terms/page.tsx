import Link from "next/link";

export const metadata = { title: "Terms of Service" };

// Placeholder wording: to be replaced after review by a lawyer before launch.
const SECTIONS: { title: string; body: string }[] = [
  { title: "The service", body: "Academic Research helps students find sources and prepare academic work. You are responsible for how you use the work you receive and for following your institution's rules." },
  { title: "Accounts", body: "One account per person. You may be signed in on up to two devices at once. Sharing an account or reselling access is not allowed." },
  { title: "Payments and coins", body: "Packages and top-ups are one-time payments in naira, with VAT added at checkout. Monthly plans renew until cancelled. Coins have no cash value and expire after 18 months without any activity." },
  { title: "Groups", body: "Group seats are charged when you pay and activate once the group reaches its minimum. If a group closes under the minimum, you may pay the difference for the full package or ask for a refund within 7 days." },
  { title: "Refunds", body: "Refunds are considered on request within 7 days of payment. Coins already used are deducted. Referral credit linked to a refunded order is cancelled." },
  { title: "Referrals", body: "Referral credit is earned on individual package purchases by people you invite, and is added to your wallet after the refund window. Self-referral is not allowed and voids the credit." },
  { title: "Changes", body: "We may update these terms. Material changes will be shown in the application before they take effect." },
];

export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <Link href="/pricing" className="text-sm font-medium text-accent hover:underline">
        Back to prices
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Terms of Service</h1>
      <p className="mt-2 text-sm text-muted">Pending legal review. This version is provided for information and may change before launch.</p>
      <div className="mt-8 space-y-6">
        {SECTIONS.map((s) => (
          <section key={s.title}>
            <h2 className="text-base font-bold text-ink">{s.title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{s.body}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
