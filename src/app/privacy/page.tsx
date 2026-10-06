import Link from "next/link";

export const metadata = { title: "Privacy Policy" };

// Placeholder wording: to be replaced after review by a lawyer before launch.
const SECTIONS: { title: string; body: string }[] = [
  { title: "What we collect", body: "Your name, email address, and, if you join a group, a verified phone number. Your projects, saved papers and uploaded files. Payment records from Paystack or Flutterwave; we never see or store full card numbers." },
  { title: "Why we collect it", body: "To provide the service, to process payments and refunds, to prevent abuse such as shared accounts or self-referral, and to send account and billing emails." },
  { title: "Abuse prevention", body: "We store a browser identifier and a one-way hash of your network address. These are used only to detect misuse of groups, referrals and free accounts." },
  { title: "Retention", body: "Uploaded files are deleted 60 days after a monthly plan ends. Projects and documents are kept while your account exists. You may ask us to delete your account at any time." },
  { title: "Sharing", body: "We share data only with the providers needed to run the service: payment processors, email and SMS delivery, hosting and the language model provider that prepares your writing." },
  { title: "Your rights", body: "You may ask for a copy of your data, its correction or its deletion, in line with the Nigeria Data Protection Act 2023." },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <Link href="/pricing" className="text-sm font-medium text-accent hover:underline">
        Back to prices
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Privacy Policy</h1>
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
