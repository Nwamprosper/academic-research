/**
 * Version 1.0 working drafts of the Terms and Conditions and the Privacy Policy (support and legal spec,
 * sections 12 and 13), seeded as the first `LegalDocument` rows. Bracketed items such as [Company legal
 * name] are left for the owner and a Nigerian lawyer; `{key}` placeholders are filled from the live config.
 * Both must be reviewed by a Nigerian lawyer before launch.
 */

export type LegalType = "terms" | "privacy";

export const LEGAL_TITLES: Record<LegalType, string> = { terms: "Terms and Conditions", privacy: "Privacy Policy" };

export const LEGAL_DRAFTS: Record<LegalType, { version: string; summary: string; body: string; changeLog: string }> = {
  terms: {
    version: "1.0",
    summary:
      "Academic Research helps you research and write your own academic work. You are responsible for what you submit. Coins pay for writing, and research stays free. Please read the full terms below.",
    changeLog: "1.0: first version (awaiting legal review).",
    body: `Operated by [Company legal name], [registered address], Nigeria ("we", "us"). Contact: [support email].

## 1. About the service

Academic Research is a web platform that searches academic sources (including OpenAlex, Semantic Scholar and Unpaywall), and uses artificial intelligence to help you draft, edit, format and present academic documents, including project briefs, literature reviews, full documents, corrections, IT reports and presentations, and to export them as PDF, Word and PowerPoint files.

## 2. Eligibility and accounts

- You must be at least 18 years old and able to enter a binding contract.
- You must give accurate information and keep your password secure.
- One person, one account. Accounts cannot be sold, shared or transferred.
- You may be signed in on up to {devices} devices. Another sign-in signs out the device used least recently. You are responsible for activity on your account.
- We may ask you to verify your email address or phone number before certain actions.

## 3. Acceptable use and academic integrity

- You are solely responsible for how you use the output, and for complying with the rules of your institution, supervisor, examiner and any publisher. Some institutions restrict or prohibit AI assistance. It is your duty to find out and comply.
- Output is a draft to support your own work. You must read, check, correct and cite it, and you must verify every reference and fact before submitting.
- We do not guarantee that output will be accepted, graded in any way, or pass any plagiarism or AI-detection tool.
- You must not use the service to: break the law or institutional rules; infringe anyone's rights; upload material you have no right to use; harass or deceive others; submit work in a way that misrepresents authorship where your institution forbids it; reverse engineer or scrape the service; remove or alter watermarks or reference IDs; bypass limits, payments, device or group rules; create fake groups, accounts or referrals; or share or resell your account, Seat ID, coins or exports.
- We may investigate suspected misuse and take action under section 13.

## 4. Your content and the output

- You keep your rights in the materials you upload and the details you enter ("Your Content").
- You give us a limited licence to process Your Content, including by sending it to our service providers (such as AI and hosting providers), only to provide, secure and improve the service for you.
- You confirm you have the rights needed to upload Your Content.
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
- Any paid package unlocks every feature. Top-ups are available to paid accounts.
- Payments are processed by Paystack and Flutterwave. We do not store your full card details.
- Prices may change for future purchases. The price shown at checkout applies to your order.
- We are required to charge applicable taxes, and we show them in your order summary.

## 7. Refunds

- Failed runs: coins are returned automatically.
- Groups that end under the minimum: members may pay the difference for the full package or request a refund within {refundDays} days.
- Duplicate or erroneous charges: we will correct them on request.
- Other cases: [refund rule to be decided, for example refund of unused coins within a stated number of days of purchase]. Nothing in these Terms limits any right you have under Nigerian consumer protection law.
- To request a refund, contact support with your order reference.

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
- Uploads and projects are subject to storage quotas and monthly upload limits shown in your account. Uploads from lapsed accounts may be deleted after notice.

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

We may update these Terms. We will tell you of material changes in advance where possible and ask you to accept the new version. If you do not accept, you may close your account.

## 16. Governing law and disputes

These Terms are governed by the laws of the Federal Republic of Nigeria. We encourage you to contact us first to resolve any complaint. Subject to your statutory rights, the courts of [state, Nigeria] have jurisdiction [confirm with lawyer, including any arbitration clause].

## 17. Contact

[Company legal name], [address], [support email].`,
  },
  privacy: {
    version: "1.0",
    summary:
      "We collect what we need to run your account, take payment, write your documents and keep the platform safe. We do not sell your personal data. You can ask to see, correct or delete your data.",
    changeLog: "1.0: first version (awaiting legal review).",
    body: `Data controller: [Company legal name], [address], Nigeria. Contact: [privacy email]. Data Protection Officer or contact: [name, email, if required]. This policy is written to align with the Nigeria Data Protection Act 2023 and related Nigeria Data Protection Commission guidance.

## 1. Data we collect

- **Account data** (from you): name, email, password (stored hashed), Google profile details if you use Google sign-in, verification status.
- **Phone data** (from you): phone number and SMS verification codes (for groups).
- **Your Content** (from you): search topics, project briefs, notes, uploaded files (PDF, Word, PowerPoint, TXT, Markdown, CSV, Excel, images), instructions, feedback and photos given for corrections.
- **Output** (generated): documents, summaries, slides, versions and exports generated for you.
- **Usage data** (automatic): features used, coin ledger, actions, errors, storage used, monthly upload counts, signed-in devices.
- **Payment data** (from you and the processor): order details, amounts, payment status, processor references. Card details are handled by the payment processor, not stored by us.
- **Group and referral data** (from you and automatic): group membership, Seat ID status, referral code, referrals, wallet balance and history.
- **Security and fraud signals** (automatic): device and browser details, network address, card checks, signals used to detect shared devices, networks or cards in groups and referrals.
- **Support data** (from you): chat and ticket messages, attachments, contact details.
- **Cookies and similar** (automatic): session and sign-in cookies, theme preference, "Keep me signed in".

## 2. How and why we use data

- Provide the service (accounts, research, writing, editing, exports): contract.
- Take payment and keep records: contract and legal obligation.
- Verify identity and protect accounts: legitimate interest and contract.
- Prevent fraud, abuse and fake groups or referrals: legitimate interest.
- Provide support and improve help: contract and legitimate interest.
- Send service messages (verification, reset, receipts, coin expiry warnings): contract.
- Send marketing: consent, which you may withdraw at any time.
- Improve and secure the service: legitimate interest.
- Comply with law: legal obligation.

Lawful bases are to be confirmed with a lawyer. We do not make decisions that have legal or similarly significant effects on you solely by automated means. Group review decisions involve human review, and you may contest them through support.

## 3. Artificial intelligence and your content

- To generate output, Your Content and relevant source text are sent to AI service providers who process it for us.
- Provider names and their handling terms: [list providers and confirm whether your content is used to train their models].
- We design writing to use only papers actually retrieved, with citations checked against them, and not to invent your details. AI output can still be wrong, so you must verify it.
- Uploaded files are private, streamed only to their owner, and counted as sources. We do not publish Your Content.

## 4. Academic search

When you search, your topic and filters are sent to academic sources (such as OpenAlex, Semantic Scholar and Unpaywall) to find papers. Those services receive the query and are subject to their own policies.

## 5. Who we share data with

Only as needed to provide the service, and under contracts that require appropriate protection:

- Hosting and file storage providers (for example Vercel and its storage service).
- AI model providers (section 3).
- Payment processors (Paystack, Flutterwave).
- SMS provider (for group verification, for example Termii) and email provider (for verification and reset messages, for example Resend).
- Google, if you sign in with Google.
- Academic data sources (section 4).
- Professional advisers, regulators, courts and law enforcement where the law requires, or to protect rights and safety.
- A buyer or successor, if our business is sold, with notice to you.

We do not sell your personal data.

## 6. International transfers

Some providers are located outside Nigeria. Where we transfer personal data abroad, we do so in line with the Nigeria Data Protection Act, using safeguards such as adequacy, contractual protections or your consent where required [confirm mechanisms with your lawyer].

## 7. Retention

- Exports: {exportDays} days.
- Uploads and projects: while your account is active. Uploads from lapsed accounts are deleted after warning [state the period].
- Account data: while the account exists, and then up to [period] for legal and fraud reasons.
- Payment and order records: at least [period required by Nigerian tax and accounting law].
- Coin ledger: while the account exists, and then as required for audit and disputes.
- Consent records: for as long as needed to prove consent.
- Chat and support records: [12 months suggested], then deleted or anonymised.
- Fraud and group-review signals: [period, kept no longer than necessary].

A nightly process handles plan lapses, retention warnings, deletion of uploads from lapsed accounts, referral crediting and coin expiry.

## 8. Your rights

Under Nigerian law you may have the right to: be informed, access your data, correct it, delete it, restrict or object to processing, receive your data in a portable format, withdraw consent, and not be subject to solely automated decisions with significant effects. To use these rights, contact [privacy email]. We will respond within the period required by law, and we may need to verify your identity. You may also complain to the Nigeria Data Protection Commission.

Account deletion: you can request deletion from the Account page or by contacting us. We delete or anonymise your data, except records we must keep (for example payment records, consent records and fraud-prevention records).

## 9. Security

We use measures such as encrypted connections, hashed passwords, private file access limited to the owner, device limits, "Sign out of all devices", email confirmation before purchases after a global sign-out, access controls and audit logs for administrators, and fraud checks. No system is perfectly secure. If a breach affects your data, we will notify you and the Commission as required by law.

## 10. Children

The service is for people aged 18 or over. We do not knowingly collect data from children. If we learn that we have, we will delete it.

## 11. Cookies and similar technologies

We use essential cookies and local storage for sign-in, security and preferences such as theme and "Keep me signed in". We do not use advertising cookies.

## 12. Changes to this policy

We will post updates here with a new version and date, and notify you of material changes. Where consent is required, we will ask again.

## 13. Contact

[Company legal name], [address], [privacy email], [phone, optional].`,
  },
};
