# PLAN: Group 3, Rating prompt

Next item in "Feedback, rating and sharing system" (`cursor.md`). Group 1 (foundations) and Group 2 (Help tab, social handles, support hours) are in. Group 3 puts the foundations to use.

## Rules (from the build brief)

- No rewards for ratings, reviews, comments or shares.
- No "100% accuracy" claims.
- Private app content never appears on a public page.
- Ratings are requested, never required. The user can dismiss, snooze or turn prompts off.

## Goal

After a user gets real value (a finished output, document or analysis), ask once, calmly, for a 1 to 5 star rating and an optional private comment. Prompt frequency follows the admin-editable `promptRules`, and quiet mode is always respected.

## Already in place (reuse, don't rebuild)

- `Rating` and `PromptState` models, `AnalyticsEvent`, `SiteConfig` (migration `20261009140000_feedback_foundations`).
- `src/lib/feedback/`: `tags.ts` and `audience.ts` (plan and region tags), `config-schema.ts` and `config.ts` (`promptRules`, 1-minute cache).
- `trackEvent`, `POST /api/analytics`, `sendEvent`.
- Quiet mode in Account, plus the local-storage fallback (`libresci-prompts`).
- `useSafeTransition` for buttons, and the rate-limit helper.

## Steps

1. **Prompt decision logic** (`src/lib/feedback/prompt.ts`, pure, unit tested)
   - Input: `PromptState`, `promptRules`, trigger, now. Output: show or skip, with a reason.
   - Checks: quiet mode and `promptsOff`; minimum successes before the first prompt; cooldown since the last prompt and the last rating; max prompts per period; backoff after dismissals.
   - Tests cover every rule boundary and quiet mode overriding everything.
2. **Server actions** (`src/lib/actions/feedback.ts`)
   - `shouldPromptAction(trigger, workType)`: loads state and config and returns the decision.
   - `submitRatingAction({ stars, comment?, trigger, workType })`: validates (zod, comment up to about 1000 characters), writes `Rating` with `plan` and `region` tags, updates `PromptState`, tracks `rating_submitted`, and is rate limited.
   - `dismissPromptAction(kind: "later" | "never")`: updates counts, `promptsOff` and the dismissal count, and tracks `rating_prompt_dismissed`.
   - Record a success (`recordSuccess`) where outputs and documents complete.
3. **Trigger points**: call `recordSuccess` and surface the prompt after:
   - an output or full document becomes ready (output page and full-document page);
   - results analysis completes;
   - a download or copy (only after a success has been counted).
   Never interrupt writing, payment or sign-in.
4. **UI** (`src/components/rating-prompt.tsx`)
   - Small, non-modal card at the bottom of the result page: five stars, optional comment box, "Not now" and "Don't ask again".
   - Keyboard accessible, with stars as a radio group and labelled. Works on phones and in light and dark mode.
   - Thank-you state with no reward wording. Copy comes from one constants file so it can be reviewed.
   - Signed-out fallback reads and writes `libresci-prompts` only after the visitor acts.
5. **Admin view** (light)
   - Admin → Feedback: average rating, count, and distribution by plan, region and work type. Recent comments, with the owner able to hide one. Include in the CSV exports.
   - Comments stay private and are never shown publicly. Public use waits for Group 4.
6. **Privacy and legal**
   - Rating comments are stored per `feedback-privacy-draft.ts`. Merge that wording only when the features go live, with 14 days' notice.
   - Deleting an account deletes its ratings, or de-links them (decide with the lawyer's retention list).
7. **Tests and verification**
   - Unit: decision logic, action validation, rate limits, quiet mode, account deletion.
   - Manual in a real browser: first prompt, snooze, never-again, quiet mode, phone layout. This is currently blocked when Neon is unreachable locally.
   - `npm run lint`, `npm test`, `tsc --noEmit`.

## Decisions to confirm

- Does the ratings dismissal count reset after a successful rating?
- When a user rates 1 or 2 stars, offer a link to support or Corrections? (Suggested: yes, a plain link, never a gate.)
- Should ratings be removed or anonymised on account deletion?

## Out of scope (later groups)

- Group 4: share card and pages. Group 5: Community. Group 6: priority quality tier. Group 7: SEO and pricing.

## Done when

- A user who finishes real work is asked at most as often as `promptRules` allows, and can say no permanently.
- Ratings land with plan and region tags, and admin can see aggregates.
- Nothing is required, rewarded or shown publicly.
- Tests, lint and typecheck pass; the `cursor.md` checklist for Group 3 is ticked.
