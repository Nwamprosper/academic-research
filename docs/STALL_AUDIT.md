# Writing pipeline stall audit

> **Status: fixes applied** (defaults approved: stage timeout 240 s, hand-off idle 2 min, no expiry on approval holds). The findings below describe the code **before** the fixes; see "Fix pass: what changed" at the end.

Scope: every path that can leave a document, chapter or output in **Waiting** / **Running** with no error, prompt or final state shown to the user. Nothing has been fixed. Findings marked **UNKNOWN** could not be confirmed from the code alone (they need production logs or a reproduction).

`config/document_types.json` does not exist. Stages are defined in code:

- Work type to document action: `src/lib/billing/full-document-pricing.ts:15-34`
- Chapter structure: `src/lib/templates/library.ts` (long documents at ~165-260, the rest in `WORK_STRUCTURES` at 302)
- Stage planner and ordering: `src/lib/full-document/plan.ts` (`planSegments` 134, `nextStep` 222)
- Statuses: `src/lib/full-document/types.ts:17-27`, `prisma/schema.prisma` (FullDocument 363, DocumentSegment 402, Generation 695)

## 1. Document types and their stages

### 1a. Full documents (`FullDocument` / `DocumentSegment`, run by `src/lib/full-document/runner.ts`)

Stage lists were produced by running `planSegments` over the resolved library template of each work type (quantitative study).
`?` = the chapter takes an optional student upload (it becomes a "fit" stage when a file is attached). `!` = blocking upload (none in the current library).

| Work type | Action | Stages, in order |
|---|---|---|
| general | full-document | prelims, ch1-ch3, abstract, consistency |
| undergraduate-project, nd-project, capstone-project | full-project | prelims, ch1, ch2, ch3?, ch4?, ch5, abstract, consistency |
| masters-dissertation | full-dissertation | same as above, plus **approval after every chapter** |
| phd-thesis | full-thesis | prelims, ch1, ch2, ch3?, ch4?, ch5?, ch6, abstract, consistency, plus approval after every chapter |
| research-proposal, grant-proposal | full-proposal | prelims, ch1-ch3, abstract, consistency |
| **seminar-paper** | full-paper | prelims, ch1-ch4, abstract, consistency (**no upload stages**) |
| term-paper | full-paper | prelims, ch1-ch4, abstract, consistency |
| technical-report, case-study | full-paper | prelims, ch1-ch4, abstract, consistency |
| institution-document | full-paper | prelims, ch1-ch3, abstract, consistency |
| journal-article | full-paper | ch1-ch6, abstract, consistency (no prelims) |
| conference-paper | full-paper | ch1-ch4, abstract, consistency (no prelims) |

Segment statuses: `queued` (shown as **Waiting**), `writing`, `awaiting_upload`, `awaiting_approval`, `complete`, `failed`, `locked` (Free-plan preview).
Document statuses: `setup`, `running`, `awaiting_upload`, `awaiting_approval`, `preview`, `complete`, `failed`, `cancelled`.

### 1b. Single outputs (`Generation`, run by `src/lib/generation/pipeline.ts`)

| Output kind | Stages | Notes |
|---|---|---|
| lit-review, background, qa | preparing, reading (ingest), writing, validating, save and charge | one model call |
| summary | as above, one section per paper or file (`GenerationSection`), resumable in steps of ~150 s | |
| it-report | as above, then per-chapter rewrite (`src/lib/it-report/rewrite.ts`) | brief required |
| presentation | as above (`writePresentation`, pipeline.ts:400), then PPTX/PDF export | needs a ready file |
| results, discussion | computed analysis (`src/lib/analysis`), then write | |
| literature-review (work type) | uses the lit-review output; no full document | |

Statuses: `pending`, `streaming`, `validating`, `complete`, `flagged`, `failed`, `paused`, `cancelled`.

### 1c. Side pipelines: corrections rounds, chapter rewrite, uploads processing, exports and figures
Covered in section 3 where they can stall. The PDF/DOCX export path (`src/lib/export/service.ts`) is synchronous with its own try/catch and a 45 s browser timeout (`pdf.ts:65`). Its failure handling was not traced line by line: **UNKNOWN**.

## 2. The reported stall (seminar paper)

Observed: Chapter Three complete; Chapter Four, Abstract and Consistency check show **Waiting**; no message.

What the code proves:

- The seminar paper has only `write` stages and no upload stage (table 1a). So **Waiting** here is segment status `queued` (copy: `src/lib/copy/full-document.ts:162`), not "waiting for your upload".
- `queued` for ch4/abstract/consistency, with ch3 `complete` and nothing `writing`, means the **hand-off to the next segment was lost** after ch3 saved.
- The document row stays `running`, which the page shows as the "Writing" spinner (`full-document-progress.tsx:125-126`). The user sees activity and no error.
- Recovery exists but is slow and conditional (finding F1): a polling page, and only after 15 minutes of no document update. Cron paths are daily or missing.

Exact trigger (why the hand-off failed): **UNKNOWN**. It needs the Vercel logs for that document id. The events to look for are `full_document.advance_rejected`, `full_document.advance_unreachable`, `full_document.local_advance_failed`, `full_document.advance_failed` (all emitted at `schedule.ts:63,65,69` and `advance/route.ts:24`). Candidate causes, none confirmed:

1. The self-request to `/api/documents/[id]/advance` is rejected or times out at 15 s (`schedule.ts:59`): a wrong `APP_URL` or `VERCEL_URL`, deployment protection, or a token mismatch.
2. The local fallback `void local()` (`schedule.ts:68`) runs un-awaited inside `after()`. The invocation can end before it finishes.
3. The invocation that wrote ch3 hits the 300 s limit (`advance/route.ts:6`) after saving but before scheduling.
4. The next invocation accepts (202) and then fails before claiming a segment. The failure is only logged (`advance/route.ts:23-25`).

## 3. Findings

Severity: **high** = user is stuck with no visible state, or money stays held; **medium** = stuck for a long time or loses the real cause; **low** = rare, or a visible state exists but is poor.

### 3a. Full documents (all 12 work types above unless stated)

| ID | Document type | Stage | Stall path | File:line | Severity | Proposed fix |
|---|---|---|---|---|---|---|
| F1 | All full-document types | Any stage boundary (reported case: after ch3) | Next segment is requested by a self-HTTP call. If it fails, the fallback is un-awaited (`void local()`), or the accepted request dies before claiming. Segment stays `queued`, document `running`, no error. Recovery only runs when (a) someone polls `GET /api/documents/[id]` **and** the document has been idle 15 min, or (b) the **daily** cleanup cron. The 10-minute watch does not call it. No counter limits hand-off retries, so it can loop silently. | `schedule.ts:52-72`; `advance/route.ts:19-26`; `runner.ts:283-285,825-838`; `cleanup/index.ts:17-21`; `vercel.json:3`; `cron/watch/route.ts:23` | **High** | Await the fallback or run it inside the same `after()`. Add a `lastAdvanceAt` / `handoffAttempts` on the document. Idle `running` threshold of about 2 min, not 15. Call `resumeStuckDocuments` from the watch route. After N failed hand-offs mark the segment and document `failed` with a message. |
| F2 | All full-document types | Segment start | After the segment is claimed as `writing`, `resolveRoute`, `generation.create` and the `generationId` update run **outside** the try/catch. Any throw leaves the segment `writing` with no error until the 15 min sweep. The throw propagates to the route, which only logs. | `runner.ts:357-385` (try starts at 391) | **High** | Move the whole body after the claim inside the try. On any error call `saveFailure`. |
| F3 | All full-document types | Any `writing` stage | No stage timeout. Writers pass no `AbortSignal` (`runner.ts` and `writers.ts`: none). The Anthropic client allows 10 min x 3 retries per call. The route is killed at 300 s. A segment cut off by the platform stays `writing` ("Writing now") for 15 min, with no message. | `anthropic.ts:17`; `advance/route.ts:6`; `types.ts:37`; `runner.ts:391-396` | **High** | Per-stage deadline (for example 240 s, under `maxDuration`) using `AbortSignal.timeout` passed to `generate`. On timeout mark the segment `failed` with "This part took too long" and offer Retry. Lower the SDK timeout and retries for these tasks. |
| F4 | All full-document types | Failure handling | The real cause is lost. Unknown errors store only the generic "This part could not be finished" and log `error.name` only. "Known" errors (`AIConfigError`, `GenerationInputError`) are **not logged at all**. A missing API key fails the document with the generic text. | `runner.ts:537-539` | **Medium** | Store a short sanitized reason on the segment (`error`) and log the message, task, document and segment ids for every failure, known or not. Never store provider text or keys. |
| F5 | All full-document types | Failure handling | `saveFailure` swallows errors: the generation-failed transaction is `.catch(() => {})`. The later segment and document updates can throw. Then the segment stays `writing` and the route only logs. `failDocument` swallows `releaseFullDocument`, so a failed document may keep coins held. | `runner.ts:540-556,560-573,578-581` | **Medium** | Make the final `failed` write the one step that must succeed (retry it). Log and surface release failures. Reconcile held coins in the sweep. |
| F6 | All full-document types | After a successful save | Post-commit code (`findUnique`, `planShares`) throws inside the same try. The catch then calls `saveFailure`, which marks the generation failed and re-queues a segment that is already `complete`. Duplicate model cost, and a possible loop. | `runner.ts:391-396,513-521,566-568` | **Medium** | Split the save from the post-save steps. Failures after commit must not re-queue the segment. |
| F7 | All full-document types | Start | The document is created as `setup`, coins are reserved, then it becomes `running`. A crash in between leaves `setup` forever ("Preparing"). `advanceOnce` ignores `setup`, `activeDocument` counts it as active (blocks every new document with "already running"), and the sweep only handles `running`. | `runner.ts:243-272,301,176-182` | **Medium** | Create directly as `running` in the reserve transaction, or sweep `setup` rows older than a few minutes (fail and release). |
| F8 | undergraduate, nd, capstone, masters, phd | `ch3?`, `ch4?`, `ch5?` with an attached upload | Race: the file turns `ready` and `chapterUploadReady` runs before `advanceOnce` writes `awaiting_upload`. The resume only matches documents already `awaiting_upload`, so it is a no-op. The document then waits for an upload that is already ready. The sweep ignores `awaiting_upload`. `chapterUploadReady` failures are only logged. Likelihood: **UNKNOWN** (found by analysis, not reproduced). | `runner.ts:316-323,780-792`; `uploads/service.ts:466-472` | **Medium** | Make `advanceOnce` re-check upload readiness inside the same transaction that writes `awaiting_upload`. Have the sweep and the poll route also re-evaluate `awaiting_upload` documents. |
| F9 | masters-dissertation, phd-thesis | Each chapter, `awaiting_approval` | Waits indefinitely, by design. Coins stay reserved and nothing says how long it has waited or that it will expire. The student sees "Waiting for your approval" with Approve and Rewrite buttons, so a prompt exists. | `plan.ts:231-232`; `runner.ts:523-526`; `full-document-progress.tsx:321` | **Low** | Keep as Needs Input. Add a visible "waiting since" and a reminder email. Decide on an expiry for the hold (**your call**). |
| F10 | All full-document types | Plan lookup | If a segment key is missing from the frozen plan, the document is failed with the generic message. The segment stays `queued`, so Retry fails the same way. | `runner.ts:353-356` | **Low** | Mark that segment `failed` with a specific message. |
| F11 | masters-dissertation, phd-thesis, and any type with an attached upload | `fit_upload` stage | An unreadable upload sends the segment to `awaiting_upload` with `attempts: 0`. The user is told (error text plus upload slot). Not silent. Noted for the Needs Input work: the slot has no "continue with labelled placeholder" action. | `runner.ts:559-565`; `full-document-progress.tsx:316,438` | **Low** | Add the placeholder option (see section 5). |
| F12 | seminar-paper (and every type with an abstract) | prelims, abstract | If the model output does not parse twice, the code throws a `GenerationInputError` with the generic message. It is treated as "known": no segment retry and no log. The document fails (visible), with no diagnosis. | `writers.ts:354,385`; `runner.ts:537` | **Low** | Covered by F4. |

### 3b. Single outputs (lit-review, background, summary, qa, it-report, presentation, results, discussion)

| ID | Document type | Stage | Stall path | File:line | Severity | Proposed fix |
|---|---|---|---|---|---|---|
| G1 | All output kinds | Stream watcher in the browser | The stream can end with no `done` or `error` event (connection dropped, proxy closed it). The read loop just exits. Nothing sets an error, `started.current` blocks a second start, and the page stays on the stage list forever. | `output-stream.tsx:78-79,126-143` | **High** | After the loop, if no terminal event arrived, fetch the status once and then either `router.refresh()` or show the error with Retry. |
| G2 | All output kinds | Failure save | The `failed` write is `.catch(() => {})`. If it fails the job stays `streaming`. After 15 min it becomes `paused` with **no error text**. | `pipeline.ts:1084-1097` | **Medium** | Retry the write. On exhaustion log and leave a reason in `error` when the job is paused. |
| G3 | All output kinds | Job start | `findFirstOrThrow` runs after the claim and outside the try. A throw leaves `streaming` with no error. | `pipeline.ts:556-564,592` | **Medium** | Move inside the try. |
| G4 | All output kinds | Whole step | No per-stage timeout. The step budget is only checked **between** sections (and not at all for single-call kinds). A long call is cut at 300 s. Then the job waits for the 15 min stale rule, becomes `paused`, is resumed from scratch up to 3 times, and finally stays `paused` with no reason. | `pipeline.ts:535,672`; `generations/[id]/advance/route.ts:7`; `stale.ts:7,29`; `job.ts:56-70` | **Medium** | Same as F3: deadline per model call. Record "timed out" as the pause reason. After the last automatic attempt set `failed` with a message and Retry. |
| G5 | All output kinds | Hand-off / resume | Same self-request pattern as F1. The job stays `pending` until stale (15 min) and then `paused`. Auto-resume is driven by the GitHub Actions watch, which **silently skips** (exit 0) when `APP_URL` or `CRON_SECRET` is missing. | `pipeline.ts:546,1075`; `schedule.ts:68`; `watch.yml:20-25` | **Medium** | Make the watch fail loudly when unconfigured. Fix as in F1. |
| G6 | All output kinds | `StillWriting` | Polls every 4 s with no cap and no failure display. It depends on `expireStaleGenerations` running on page render. | `output-stream.tsx:227-232`; `outputs/[outputId]/page.tsx:99,124,294` | **Low** | Add a "taking longer than usual" message after a few minutes and a Cancel/Retry. |
| G7 | All output kinds | Cron swallowing | `.catch(() => ({ resumed: -1 }))` and `.catch(() => null)` hide failures of the watch. | `cron/watch/route.ts:23`; `job.ts:65-69` | **Low** | Log with the error name. |

### 3c. Side pipelines

| ID | Document type | Stage | Stall path | File:line | Severity | Proposed fix |
|---|---|---|---|---|---|---|
| C1 | Any output with corrections | Corrections round | Advanced only by the browser calling `POST /api/corrections/[roundId]` in a loop. If the tab closes, the round stays `running` until the user returns. The "stalled" note after 3 failures has no Retry and no stop. No server sweep. | `corrections-screen.tsx:709-740`; `corrections/types.ts:75`; `corrections/service.ts:204-217` | **Low** | Add a sweep, plus a Retry button on the stalled notice. |
| U1 | Any type with uploads (incl. chapter uploads) | File processing | `after(() => processProjectFile(...))` has no catch, and `findUniqueOrThrow` is outside the try. The file stays `processing` until the 15 min read-time expiry, then `failed` with a message (recovery exists). Only the project-files poll hides non-OK responses. | `uploads/[fileId]/complete/route.ts:18`; `uploads/service.ts:50,395-396,481`; `project-files.tsx:166` | **Low** | Wrap in try/catch and mark failed immediately. |
| X1 | it-report, any chapter rewrite | Chapter rewrite | One synchronous POST (300 s). A killed function makes the browser show the generic failure text. A visible final state exists. | `chapter-rewrite.tsx:76-99`; `rewrite/route.ts:8` | **Low** | None needed beyond the shared timeout. |
| X2 | All with exports, figures | Export, figures | Not traced end to end. | `export/service.ts`; `figures-panel.tsx:46-48` | **UNKNOWN** | Trace in the fix pass. |

## 4. Where nothing recovers a stuck job

| Thing | Timeout today | Recovery when a worker restarts |
|---|---|---|
| Full document segment (`writing`) | None per stage. 15 min "stuck" (`types.ts:37`) | Polling page (needs the page open) or daily cron (`vercel.json:3`). Not in the 10 min watch. |
| Full document `running`, no segment writing | 15 min idle | Same as above |
| Full document `setup` | None | **None** (F7) |
| Full document `awaiting_upload` | None | **None** (F8) |
| Full document `awaiting_approval` | None (by design) | n/a |
| Generation `pending`/`streaming`/`validating` | 15 min stale (`stale.ts:7`) | Paused on page read, in the daily cron, and in the 10 min watch if the GitHub secrets exist. Resumed at most 3 times and only within 6 h (`job.ts:56-70`). Then stays `paused`. |
| Model call | SDK 10 min x 3 retries (`anthropic.ts:17`); OpenAI 120 s x 3 (`openai.ts:15`) | n/a |
| Uploaded file `uploaded`/`processing` | 15 min on read (`service.ts:50`) | Marked `failed` when the project is read |
| Corrections round | 6 min per section (`types.ts:75`) | Only when the user's tab polls |

## 5. Frontend polling

| Component | Stops when | Problem | File:line | Severity | Proposed fix |
|---|---|---|---|---|---|
| Full document progress | Document is settled (`complete`, `failed`, `cancelled`, `preview`) | An unknown status string never stops polling (acceptable) but shows the raw string. **Every non-OK or failed poll is ignored** (`!response?.ok` returns silently), so a logged-out session, a 404 or a 500 looks like "still writing". No stall detection: a `queued` or `writing` segment can sit forever. "Try again" only appears for `failed`. A stuck `running` document offers only Cancel. | `full-document-progress.tsx:85-100,125-126,131-135,286` | **High** | Show an error banner after repeated failed polls, with Retry. Show "no progress for N minutes" with a Retry action that calls the sweep for this document. Stop only on a final state. |
| Output stream | Terminal event, or the 270 s watcher ends | See G1. | `output-stream.tsx:126-143`; `watch.ts:14` | **High** | See G1. |
| StillWriting | Never (page refresh) | See G6. | `output-stream.tsx:227-232` | **Low** | See G6. |
| Project files | No file `uploaded`/`processing` | Failed polls ignored. | `project-files.tsx:166,178` | **Low** | Show error after repeated failures. |
| Figures panel | Nothing processing | `listFiguresAction(...).catch(() => null)` ignored. No cap. | `figures-panel.tsx:40-48` | **Low** | Same. |
| Corrections screen | Round not `running` | Shows "stalled" after 3 failures, no Retry. | `corrections-screen.tsx:709-749` | **Low** | See C1. |
| AutoRefresh (billing return) | 12 refreshes | Stops with no result shown if still pending. Not a writing stage. | `auto-refresh.tsx:7-17` | **Low** | Out of scope for this audit. |

## 6. Proposed fix pass (needs your approval)

Everything below is in the same order as your list. Generation text (prompts, writers, `lib/ai/prompts`) is not touched.

1. **Final states.** Each stage ends in Done, Failed or Needs Input. No new DB enum is needed (status columns are strings). Needs Input = existing `awaiting_upload` / `awaiting_approval`, plus a new `needs_input` for missing required fields. Every state carries a user-visible message (`error` / `message` on the segment and the document).
2. **Needs Input UI.** Lists the required fields and a "Continue with labelled placeholder" action. For chapters with an optional upload this maps to the existing labelled-draft behaviour (`PLANNED_METHOD_LABEL`, `ILLUSTRATIVE_RESULTS_LABEL` in `library.ts:~120-135`).
3. **Caught errors.** Every catch sets Failed, stores a sanitized message, and logs the real error (F2, F4, F5, F6, G2, G3, U1). Remove silent `.catch(() => {})` on state writes.
4. **Timeouts.** Per-stage deadline below the 300 s route limit (F3, G4), marking Failed with Retry. Lower SDK timeout and retries for these tasks.
5. **Recovery.** One sweep for `setup`, `running`-idle, `writing`, `awaiting_upload` with a ready file, and generations. Run it from the 10 min watch, the daily cron and the poll route. Idle threshold of about 2 min for hand-off. Make the watch fail loudly if its secrets are missing. Await the local fallback (F1, F7, F8, G5).
6. **Frontend.** Polling stops only on a final state. Show poll errors, a "no progress" notice and a Retry button. Fix the stream ending without an event (G1).
7. **Tests**, one file per document type, each covering a mid-stage failure, a Needs Input case and a timeout. Types: general, project (undergraduate/nd/capstone), dissertation, thesis, proposal (research/grant), seminar paper, term paper, technical report/case study/institution document (full-paper family), journal article, conference paper, and the output kinds lit-review, background, summary, qa, it-report, presentation, results, discussion. Existing `src/lib/full-document/__tests__/runner.test.ts` is the base.

### Decisions I need from you before fixing

- Stage timeout value (proposed 240 s) and idle hand-off threshold (proposed 2 min).
- Whether a `awaiting_approval` hold on coins should expire (F9) and after how long.
- Whether the watch (GitHub Actions, every 10 min) can be relied on, or whether recovery must also run from Vercel cron (Hobby plans only allow daily cron; `vercel.json:3`). **UNKNOWN**: the Vercel plan and whether `APP_URL` / `CRON_SECRET` are set in GitHub secrets.
- Per-type tests: one file per work type (as listed above) is about 17 files. Say so if you prefer one parameterised file.

## 7. Not verified

- Root cause of the reported seminar-paper stall (section 2): needs logs for that document id.
- Whether Vercel freezes the function when the un-awaited local fallback outlives `after()`. Assumed from the platform contract, not observed.
- Production values of `APP_URL`, `VERCEL_URL`, `CRON_SECRET`, `AUTH_SECRET` and the GitHub watch secrets.
- Export, figures and analysis pipelines (X2).
- Anything under `e2e-*` and `.idea/` (untracked, unrelated to this audit). A temporary test used to print the stage lists was created and deleted. No tracked files were changed other than this report.

## 8. Fix pass: what changed

| Finding | Change |
|---|---|
| F1, G5 | `requestAdvance` registers its local fallback with `after()`; the advance route uses `fallback: "none"`. `resumeStuckDocuments` treats a running document with no segment writing as lost after 2 min (`HANDOFF_IDLE_MS`), counts each retry in the new `FullDocument.handoffs` column (migration `20261024000000_stall_recovery`), and after 3 fails it with a message. It now also runs from the 10-minute watch. The watch workflow fails loudly when its secrets are missing. |
| F2, F3 | Everything after the claim is inside the try. Each segment runs under `withDeadline` (240 s, abort signal passed to every model call). A timeout fails the segment and document with "took too long" and Retry. `STUCK_MS` is 6 min. |
| F4, F5, G2, G3 | Every failure is logged with its cause. The failed state is written with retries (`persist` / `persistState`). Unreadable-job loads end as failed. |
| F6 | A failure after a segment is saved no longer re-queues it. |
| F7 | Documents stuck in `setup` past 5 min are failed and released by the sweep. |
| F8 | After deciding to wait for an upload, the runner re-checks readiness. The sweep resumes `awaiting_upload` documents whose file is ready. |
| F10 | A segment missing from the plan is marked failed with its own message. |
| Needs Input | New `continueWithPlaceholder`. The progress page lists what a chapter needs and offers "Continue with a labelled placeholder". Start refusals return the missing fields (`needs`). |
| G1, G6 | The output stream shows "connection lost" with a Check again button when it ends without a result. `StillWriting` says when it is slow. |
| G4, G7 | Each generation step has a 280 s limit. Stale jobs older than 6 min are paused with a reason, or failed after 3 automatic attempts. Watch errors are logged. |
| Polling | The progress page shows an error banner after 3 failed checks, flags an unexpected status, flags 3 minutes without progress, and offers "Retry this step". It stops only in a final state. |

Not changed: C1 (corrections rounds), U1 and the project-files and figures polls (low severity), and X2 (exports), as noted above.
