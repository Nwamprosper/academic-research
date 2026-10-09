/**
 * Version 1.1 of the Terms and Conditions and the Privacy Policy, for legal review before publishing at
 * /admin/content (`npm run legal:prepare` saves both as unpublished versions). The business details below
 * are the only owner-supplied facts; `{key}` placeholders are filled from the live config when shown.
 * Both are material changes, so publishing them schedules them with 14 days' email notice.
 */
import { PRIVACY_EMAIL, SUPPORT_EMAIL } from "@/lib/copy";
import type { LegalType } from "./drafts";

export const BUSINESS = {
  name: "Libresci",
  rcNumber: "[RC number]",
  address: "204 Ziks Avenue, Awka, Anambra State",
  /** The state whose courts hear disputes. */
  courts: "Anambra State",
  /** Approved by the owner (Oct 9). Coins are counted as spent in the order they were received. */
  refundRule:
    "within {refundDays} days of buying a package or top-up, you may ask for a refund of the coins from that purchase that you have not used. Coins are counted as spent in the order you received them. We refund the matching share of the price you paid (for example, if half of the purchase's coins are unused, half the price), less any payment processing fees we cannot recover. Free coins, bonus coins and wallet credit are not refundable. After {refundDays} days, unused coins are not refundable, but they stay in your account as set out in section 5. Cancelling an international monthly plan stops the next payment; it does not refund the current period.",
};

const operator = `${BUSINESS.name} (RC ${BUSINESS.rcNumber}), ${BUSINESS.address}, Nigeria`;

export const LEGAL_V1_1: Record<LegalType, { version: string; summary: string; body: string; changeLog: string }> = {
  terms: {
    version: "1.1",
    summary:
      "Libresci helps you research and write your own academic work. You are responsible for what you submit. Coins pay for writing, and research stays free. We email you at least {noticeDays} days before a material change to these terms. Please read the full terms below.",
    changeLog:
      "1.1: company details and contact address added; refund rule for unused coins; results analysis and discussion of findings described; 14 days' email notice before material changes; courts for disputes named.",
    body: `Operated by ${operator} ("we", "us"). Contact: ${SUPPORT_EMAIL}.

## 1. About the service

Libresci is a web platform that searches academic sources (including OpenAlex, Semantic Scholar and Unpaywall) and uses artificial intelligence to help you draft, edit, format and present academic documents, including project briefs, literature reviews, full documents, corrections, IT reports and presentations. It can also run statistical analysis on results data you upload (CSV and Excel files), describe the results and discuss them against the papers you select, and export documents as PDF, Word and PowerPoint files.

## 2. Eligibility and accounts

- You must be at least 18 years old and able to enter a binding contract.
- You must give accurate information and keep your password secure.
- One person, one account. Accounts cannot be sold, shared or transferred.
- You may be signed in on up to {devices} devices. Another sign-in signs out the device used least recently. You are responsible for activity on your account.
- We may ask you to verify your email address or phone number before certain actions.

## 3. Acceptable use and academic integrity

- You are solely responsible for how you use the output, and for complying with the rules of your institution, supervisor, examiner and any publisher. Some institutions restrict or prohibit AI assistance. It is your duty to find out and comply.
- Output is a draft to support your own work. You must read, check, correct and cite it, and you must verify every reference, fact and statistic before submitting.
- Statistical analysis is calculated from the data you upload. You are responsible for the data, for choosing suitable tests and for interpreting the results correctly.
- We do not guarantee that output will be accepted, graded in any way, or pass any plagiarism or AI-detection tool.
- You must not use the service to: break the law or institutional rules; infringe anyone's rights; upload material or data you have no right to use, including personal data of research participants without a lawful basis; harass or deceive others; submit work in a way that misrepresents authorship where your institution forbids it; reverse engineer or scrape the service; remove or alter watermarks or reference IDs; bypass limits, payments, device or group rules; create fake groups, accounts or referrals; or share or resell your account, Seat ID, coins or exports.
- We may investigate suspected misuse and take action under section 13.

## 4. Your content and the output

- You keep your rights in the materials, data and images you upload and the details you enter ("Your Content").
- You give us a limited licence to process Your Content, including by sending it to our service providers (such as AI and hosting providers), only to provide, secure and improve the service for you.
- You confirm you have the rights needed to upload Your Content, and that any data about research participants has been collected and anonymised as your institution and the law require.
- As between you and us, and subject to the rights of others in source materials, you may use the output for your academic and professional purposes. Output can resemble other users' output or published text, and we do not guarantee uniqueness.
- Papers and sources shown are owned by their authors and publishers and are subject to their own terms. Open-access links go to third-party sites.

## 5. Coins

- Coins are a prepaid balance used for writing actions. The cost appears on each action before you confirm it.
- Research, viewing, and exporting existing work remain available at 0 coins.
- Coins have no cash value, are not transferable, and are not refundable except as stated in these Terms.
- When a writing run fails, coins are returned automatically.
- A finish-line reserve may prevent optional actions that would leave too few coins for your main document.
- Coins expire only after {expiryMonths} months of account inactivity. We will warn you by email at least 30 days before expiry.
- We may change coin costs for future actions. Changes do not alter balances you already hold, and costs are always shown before you confirm.

## 6. Plans, prices and payment

- Free accounts receive {freeCoins} coins once, exports with a visible "Free version" watermark, a preview of the preliminary pages and Chapter 1, and one {freeSlides}-slide deck.
- Nigerian one-time packages: SIWES {price.siwes} for {coins.siwes} coins, Seminar {price.seminar} for {coins.seminar} coins, Project {price.project} for {coins.project} coins. Bundles receive a {bundlePct}% discount when bought together in one checkout. VAT of {vatPct}% is added to naira prices.
- International monthly plans: {price.intl_student} for {coins.intl_student} coins a month and {price.intl_pro} for {coins.intl_pro} coins a month, without VAT. Monthly coins do not roll over. You may cancel from the Billing page, effective at the end of the paid period.
- Any paid package unlocks every feature, including results analysis and the discussion of findings. Top-ups are available to paid accounts.
- Payments are processed by Paystack and Flutterwave. We do not store your full card details.
- Prices may change for future purchases. The price shown at checkout applies to your order.
- We are required to charge applicable taxes, and we show them in your order summary.

## 7. Refunds

- Failed runs: coins are returned automatically.
- Groups that end under the minimum: members may pay the difference for the full package or request a refund within {refundDays} days.
- Duplicate or erroneous charges: we will correct them on request.
- Unused coins: ${BUSINESS.refundRule}
- Nothing in these Terms limits any right you have under Nigerian consumer protection law, including the Federal Competition and Consumer Protection Act 2018.
- To request a refund, contact ${SUPPORT_EMAIL} with your order reference. Approved refunds are paid to the original payment method.

## 8. Groups (Nigeria)

- Group seats cost {seatPct}% of the package price. A group needs {groupMin} to {groupMax} paying members within {groupHours} hours of creation.
- Each member receives a personal Seat ID, tied to that member's verified account. Seat IDs cannot be shared or transferred. {seatAttempts} wrong attempts lock entry for {seatLockMinutes} minutes.
- Only distinct payers count (separate email, phone number and payment card).
- We may hold, review, close or void groups that appear to share a device, network or card, or that otherwise appear artificial, and may withdraw the group discount.
- No referral credit is earned on group purchases.
- Each member's work is generated independently and kept private from other members.

## 9. Referrals and wallet credit

- You earn {referralPct}% of the package price paid by each friend you refer, as wallet credit, credited {refundDays} days after their payment (and not if the payment is refunded).
- Wallet credit can be used at checkout. It has no cash value unless we state otherwise.
- Self-referral and artificial referrals are prohibited and blocked by account, phone, browser and card checks. We may cancel credit earned in breach.

## 10. Exports, watermarks and reference IDs

- Free exports carry a visible "Free version" watermark.
- Every PDF, Word and PowerPoint export carries a small hidden reference ID that traces it to your account. You consent to this. It is used to protect the platform, resolve disputes and investigate misuse or leaks.
- You must not remove or interfere with reference IDs or watermarks.
- Exports are stored for {exportDays} days. Download them promptly. We are not responsible for exports removed after that period.
- Uploads and projects are subject to storage quotas and monthly upload limits shown in your account. Uploads from lapsed accounts are deleted {lapseDays} days after the plan lapses, after email warnings.

## 11. Availability and changes to the service

- We work to keep the service available but do not promise uninterrupted access. We may suspend the service for maintenance or security.
- Third-party services (AI providers, academic databases, payment, SMS and email providers) may be unavailable or change, which may affect features.
- We may add, change or remove features. If we remove a feature you paid for in a way that materially reduces its value, we will offer a fair remedy.

## 12. Disclaimers and limits of liability

- The service and output are provided "as is" to the extent allowed by law. Output may contain errors, omissions or outdated information.
- We are not responsible for the consequences of your submission of output to any institution, including penalties, failed assessments or disciplinary action.
- To the extent allowed by law, we are not liable for indirect or consequential loss, loss of grades, opportunities or data, and our total liability for any claim is limited to the amount you paid us in the 12 months before the claim.
- Nothing in these Terms excludes liability that cannot be excluded by law, including for fraud, or limits your statutory consumer rights.

## 13. Suspension and termination

- You may stop using the service and delete your account at any time.
- We may suspend or end your access, remove content and withhold coins or credit if you breach these Terms, misuse the service, commit fraud, or if required by law. Where reasonable, we will tell you why and allow you to respond.
- Sections which by nature continue (liability, disputes, intellectual property) survive termination.

## 14. Indemnity

You agree to cover reasonable losses we suffer from your breach of these Terms or your unlawful use of the service, to the extent allowed by law.

## 15. Changes to these Terms

We may update these Terms. For a material change, we will email you at least {noticeDays} days before it takes effect and show the new version on this page with its effective date. When it takes effect, we will ask you to accept it before you continue. If you do not accept, you may close your account before that date. Minor changes (such as corrections and clarifications) take effect when published.

## 16. Governing law and disputes

These Terms are governed by the laws of the Federal Republic of Nigeria. Please contact us first at ${SUPPORT_EMAIL} so we can try to resolve any complaint. Subject to your statutory rights, the courts of ${BUSINESS.courts}, Nigeria have jurisdiction.

## 17. Contact

${operator}. Email: ${SUPPORT_EMAIL}.`,
  },
  privacy: {
    version: "1.1",
    summary:
      "We collect what we need to run your account, take payment, write your documents and keep the platform safe. We do not sell your personal data. You can ask to see, correct or delete your data.",
    changeLog:
      "1.1: company details and privacy contact added; service providers named; uploaded results data covered; retention periods stated; 14 days' email notice before material changes.",
    body: `Data controller: ${operator}. Contact for privacy questions and requests: ${PRIVACY_EMAIL}. This policy is written to align with the Nigeria Data Protection Act 2023 and related Nigeria Data Protection Commission guidance.

## 1. Data we collect

- **Account data** (from you): name, email, password (stored hashed), Google profile details if you use Google sign-in, verification status.
- **Phone data** (from you): phone number and SMS verification codes (for groups).
- **Your Content** (from you): search topics, project briefs, notes, uploaded files (PDF, Word, PowerPoint, TXT, Markdown, CSV, Excel, images), results data you upload for analysis, instructions, feedback and photos given for corrections.
- **Output** (generated): documents, summaries, slides, statistical tables and charts, versions and exports generated for you.
- **Usage data** (automatic): features used, coin ledger, actions, errors, storage used, monthly upload counts, signed-in devices.
- **Payment data** (from you and the processor): order details, amounts, payment status, processor references. Card details are handled by the payment processor, not stored by us.
- **Group and referral data** (from you and automatic): group membership, Seat ID status, referral code, referrals, wallet balance and history.
- **Security and fraud signals** (automatic): device and browser details, network address (stored as a salted hash for rate limits), card checks, signals used to detect shared devices, networks or cards in groups and referrals.
- **Support data** (from you): chat and ticket messages, attachments, contact details.
- **Cookies and similar** (automatic): session and sign-in cookies, theme preference, "Keep me signed in".

Results data should not identify research participants. Please anonymise it before uploading.

## 2. How and why we use data

- Provide the service (accounts, research, writing, analysis, editing, exports): contract.
- Take payment and keep records: contract and legal obligation.
- Verify identity and protect accounts: legitimate interest and contract.
- Prevent fraud, abuse and fake groups or referrals: legitimate interest.
- Provide support and improve help: contract and legitimate interest.
- Send service messages (verification, reset, receipts, coin expiry warnings, notice of changes to our terms): contract.
- Send marketing: consent, which you may withdraw at any time.
- Improve and secure the service: legitimate interest.
- Comply with law: legal obligation.

We do not make decisions that have legal or similarly significant effects on you solely by automated means. Group review decisions involve human review, and you may contest them through support.

## 3. Artificial intelligence and your content

- To generate output, Your Content and relevant source text are sent to Anthropic, PBC (United States), which provides the Claude models we use, under its commercial terms. Under those terms, content we send is not used to train its models, and it is kept only for a limited period for safety and abuse monitoring.
- Statistical analysis is calculated on our own servers. Only the computed results, never your full data file, are sent to the AI provider to describe and discuss them.
- We design writing to use only papers actually retrieved, with citations and numbers checked against them, and not to invent your details. AI output can still be wrong, so you must verify it.
- Uploaded files are private, streamed only to their owner, and counted as sources. We do not publish Your Content.

## 4. Academic search

When you search, your topic and filters are sent to academic sources (OpenAlex, Semantic Scholar and Unpaywall) to find papers. Those services receive the query, not your account details, and are subject to their own policies.

## 5. Who we share data with

Only as needed to provide the service, and under contracts that require appropriate protection:

- Hosting and file storage: Vercel Inc. (United States), including private Vercel Blob storage for uploads and exports.
- Database: Neon (Databricks, Inc., United States).
- AI model provider: Anthropic, PBC (section 3).
- Payment processors: Paystack Payments Limited and Flutterwave.
- SMS provider: Termii (for phone verification in groups).
- Email provider: Resend (for verification, password reset, receipts and service messages).
- Google, if you sign in with Google.
- Academic data sources (section 4).
- Professional advisers, regulators, courts and law enforcement where the law requires, or to protect rights and safety.
- A buyer or successor, if our business is sold, with notice to you.

We do not sell your personal data.

## 6. International transfers

Some providers (including Vercel, Neon, Anthropic, Resend and Google) are located outside Nigeria. Where we transfer personal data abroad, we do so in line with the Nigeria Data Protection Act 2023, relying on contractual safeguards with each provider and, where required, your consent.

## 7. Retention

- Exports: {exportDays} days, then deleted.
- Uploads, results data and projects: while your account is active. When a paid plan lapses, uploaded files are deleted {lapseDays} days later, after email warnings 30 and 7 days before. You can delete any file or output yourself at any time.
- Account data: while the account exists. When you ask us to delete your account, we delete or anonymise it within 30 days, except the records below.
- Payment, order and coin ledger records: 6 years after the transaction, as required for tax and accounting.
- Consent records: for as long as the account exists and 6 years after, to prove what was accepted.
- Chat assistant conversations: {chatMonths} months, then anonymised.
- Support tickets: 2 years after they are closed.
- Fraud and group-review signals: up to 12 months, or longer while a review or dispute is open.
- Rate-limit records: 24 hours (network addresses are stored only as salted hashes).

A nightly process handles plan lapses, retention warnings, deletion of uploads from lapsed accounts, deletion of expired exports, anonymisation of old chats, referral crediting and coin expiry.

## 8. Your rights

Under Nigerian law you may have the right to: be informed, access your data, correct it, delete it, restrict or object to processing, receive your data in a portable format, withdraw consent, and not be subject to solely automated decisions with significant effects. To use these rights, contact ${PRIVACY_EMAIL}. We will respond within 30 days, and we may need to verify your identity. You may also complain to the Nigeria Data Protection Commission.

Account deletion: you can request deletion from the Account page or by contacting us. We delete or anonymise your data, except records we must keep (section 7).

## 9. Security

We use measures such as encrypted connections, hashed passwords, private file access limited to the owner, device limits, "Sign out of all devices", email confirmation before purchases after a global sign-out, rate limits, access controls, two-step sign-in and audit logs for administrators, and fraud checks. No system is perfectly secure. If a breach affects your data, we will notify you and the Commission as required by law.

## 10. Children

The service is for people aged 18 or over. We do not knowingly collect data from children. If we learn that we have, we will delete it.

## 11. Cookies and similar technologies

We use essential cookies and local storage for sign-in, security and preferences such as theme and "Keep me signed in". We do not use advertising or analytics cookies.

## 12. Changes to this policy

We will post updates here with a new version and effective date. For a material change, we will email you at least {noticeDays} days before it takes effect. Where consent is required, we will ask again.

## 13. Contact

${operator}. Email: ${PRIVACY_EMAIL}.`,
  },
};

/** Business details still showing their bracketed placeholder. */
export function missingBusinessDetails(): string[] {
  return Object.entries(BUSINESS)
    .filter(([, value]) => /^\[.*\]$/.test(value.trim()))
    .map(([key]) => key);
}
