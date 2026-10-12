# WS5 plan: wallet withdrawals (awaiting approval; no code written)

## Step 1 finding
No withdrawals exist. Only stubs: `WalletCredit.reason` comment lists "payout"; `payoutMinimumKobo` in `src/lib/billing/defaults.ts` (default null = off, editable via `setPricingRule`); "Payout" label in `src/lib/copy/billing.ts`. Wallet = sum of `WalletCredit` rows in kobo (`walletCreditBalance`, `src/lib/referrals/service.ts`); referral commission only enters it after the refund window (`creditDueReferrals`), so wallet balance is already "cleared" credit. `docs/Libresci_Master_Plan.md` and `docs/Libresci_Final_QA_Prompt.md` are not in the repo (only CODEMAP.md and this plan).

## Data model (one migration)
`Withdrawal`: id, userId, amountKobo (Int), status (`pending|approved|paid|rejected`), bankName, accountNumber (10 digits), accountLast4, accountName, idempotencyKey (unique per user), rejectReason?, payoutReference?, requestedAt, approvedAt?, paidAt?, rejectedAt?, decidedBy? (admin id).
- One open request per user: partial unique index in the migration SQL on `userId` where status in (`pending`,`approved`).
- No new config model: the minimum is the existing `payoutMinimumKobo` rule; default changes from null to 500000 (NGN 5,000), editable in admin settings.

## Ledger (`WalletCredit`, kobo)
- Request: row `-amount`, reason `payout`, referenceId = withdrawal id (reserves the money; balance check and insert in one transaction).
- Reject: row `+amount`, reason `payout_return` (money back in wallet).
- Paid: no new row (already deducted); reference and date stored on the withdrawal.
- Copy labels for the two reasons added next to the existing "Payout".

## Statuses
pending -> approved -> paid; pending or approved -> rejected (reason required, funds returned). Paid and rejected are final. Each change is one transaction that checks the current status, so a repeated click cannot double-apply.

## Service and rules (`src/lib/withdrawals/service.ts`)
`requestWithdrawal` (validates: signed-in, amount integer kobo >= minimum and <= balance, bank in list, 10 digits, name present; one open request; idempotency key), `approve`, `reject`, `markPaid`, `listForUser`, `listForAdmin`. Nothing in the app calls a payment provider; payout is manual.

## User screens
Wallet page (`account/wallet`) gets a "Withdraw" button opening a form (bank list from `src/lib/withdrawals/banks.ts`, 10-digit account number, account name, amount in naira, shows minimum and available). Submit button disables on first click; a hidden idempotency key covers double submits. Below it: current request status (Pending, Approved, Paid with date and reference, Rejected with reason) and a history list. Account numbers shown masked (`******1234`). Blocked with a clear message below the minimum, with a request already open, or with pending-only credit.

## Admin
`/admin/withdrawals` (queue by status, mirrors `admin/refunds`) with Approve, Reject (reason), Mark paid (reference). Permission: existing `money` (owner, finance). Full account number only in the detail panel for those roles; lists mask it. Server actions in `src/lib/actions/admin-withdrawals.ts`, each calling `recordAudit` (`src/lib/admin/audit.ts`) in the same transaction as the ledger change. Link added to the admin nav.

## Emails
`sendPlainEmail` (`src/lib/email.ts`) on requested, approved, paid and rejected, copy in `src/lib/copy/withdrawals.ts`; skipped quietly if email is not configured. No email carries the full account number. In-app message = the status and history on the wallet page.

## Tests (vitest, DB and email mocked, no AI calls)
Request rules (minimum, balance, pending-only, one open, double submit), reservation and return ledger rows, status transitions, admin-only and audit rows, masking. Because the two QA documents are missing, I will write these as WS5 tests and report PASS/FAIL/BLOCKED against that list; T15 and T17 by name stay BLOCKED unless you add the QA file.

## Files (small diffs)
New: migration, `src/lib/withdrawals/{service,banks}.ts`, `src/lib/actions/{withdrawals,admin-withdrawals}.ts`, `src/lib/copy/withdrawals.ts`, wallet form component, `admin/withdrawals/page.tsx`, tests. Edited: `prisma/schema.prisma`, `defaults.ts` (default), `copy/billing.ts` (labels), `account/wallet/page.tsx`, admin nav, `docs/CODEMAP.md`.

## Decisions for you
1. Store the full account number in plain text (needed to pay manually), shown masked everywhere except the admin detail panel?
2. Can credits from admin goodwill adjustments be withdrawn, or only referral commission? (Default: all wallet credit.)
3. Add the QA prompt file, or accept my own test list?
