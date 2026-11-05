# T10a implementation verification — round 1

- **Verifier:** independent implementation verifier R1
- **Base:** `main` `16af3b4`
- **Scope:** uncommitted T10a implementation only.  T10b (real Discord-provider scheduled-DM receipt and receiver confirmation) is explicitly outside this verdict.
- **Verdict:** **PASS — T10a local implementation and automatic-verification acceptance is satisfied.**

## Acceptance mapping and fresh evidence

| Acceptance criterion | Direct evidence | Result |
| --- | --- | --- |
| Active invited nonparticipant can query only current final schedules; anonymous/inactive are denied; KST, Monday-first, strict offset ISO, 93-day cap, overlap and private DTO boundary | `tests/calendar-reminders.integration.test.ts` tests the active nonparticipant, inactive denial, invalid/missing-offset ISO, 93-day rejection, overnight month overlap, every stale/non-final source, and private-DTO absence. `tests/e2e/calendar.spec.ts` tests anonymous/inactive redirect, SSR/reload/client navigation, UTC and Los Angeles rendering of the same KST overnight event, month/week/list controls, keyboard operation and 360px overflow. Source inspection confirms one `events` mapping and the same `/parties/{eventId}` URL for all views in `src/routes/calendar.tsx`, with server-derived actor identity in `src/server/calendar.functions.ts`. | PASS |
| Same finalization transaction captures one `now`, creates only strictly future 24h/1h reminders, semantically deduplicates, and rolls back atomically | `finalizeProposalIfUnanimous` captures `now` once after the event lock and passes it to `enqueueScheduleReminders` (`src/modules/events/internal/proposal-transitions.server.ts`). The focused PG test covers 25h, exact/just-after 24h, exact/just-after 1h, repeated enqueue semantic dedupe, selected participants, caller rollback, and an injected outbox-insert failure that rolls back the finalization. `notification_outbox` has the `(kind, semantic_key, recipient_key)` uniqueness constraint. | PASS |
| Cancel/leave/current-proposal/status/start guards; six recoverable states; lease fence; terminal history; readiness/late consent/provider failure | The focused PG suite directly tests all six recoverable states (`scheduled`, `leased`, `retry_wait`, `paused_readiness`, `paused_provider`, `blocked_unsupported_kind`), clears leases on cancellation, preserves delivered and `failed_terminal` rows, preserves terminal proposal-request history, rejects stale current-proposal/phase/proposal-status/left/start boundaries without HTTP, handles readiness and late reconfirmation, retries provider network failure, expires work, and fences a leased transport completion after cancellation. It uses the real outbox worker and PostgreSQL; only the Discord transport is a stub. | PASS |
| Complete web states and non-mutating calendar UI | The fresh browser suite proves loading/error/retry/latest-response behavior with real server-function requests; empty state; SSR/reload/client navigation; KST across UTC/LA; 360px keyboard use and no page overflow; selected view/date preservation; and no stale response overwrite. Source inspection shows `editable={false}`, no drag/resize mutation handlers, common compact `Button` controls (`44px` minimum), `headerToolbar={false}`, and imported FullCalendar v7 classic theme/CSS with service-token variables. The verifier directly inspected the supplied 1280px month and 600px week screenshots: both show Monday-first grid, KST-facing controls, tokenized classic styling, 44px controls, and no apparent page-width overflow. | PASS |
| Server/client boundary, production, design, documentation, and diff integrity | `createServerOnlyFn(() => import('../modules/events/calendar.js'))` isolates the `pg` calendar module. Fresh production output contains no calendar DB/reminder implementation markers, `pg`/`pg-pool`, credential-name markers, or PostgreSQL connection strings. `pnpm build`, production smoke, design sync, and diff check pass. README has all six metadata fields; INDEX mirrors status/summary/date; README links PRD/TDD/TASKS/ADR-0001/ADR-0002/WEB-CONTRACT/VERIFICATION; accepted ADR-0001 has no diff. `.stitch/metadata.json`, `DESIGN.md`, and generated tokens are unchanged, which is correct because no Stitch mockup/design-source change is part of T10a. | PASS |

## Commands and actual results

| Command | Result |
| --- | --- |
| `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm exec vitest run tests/calendar-reminders.integration.test.ts` | **1 file, 9 tests passed** |
| `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test` | **21 files, 147 tests passed** |
| `pnpm exec playwright test tests/e2e/calendar.spec.ts` | **6 tests passed** |
| `pnpm test:e2e` | **65 tests passed** (runner completed with exit 0) |
| `pnpm typecheck` | passed |
| `pnpm lint` | passed; 0 warnings/errors |
| `pnpm build` | passed |
| `pnpm verify:production` | passed twice on isolated loopback ports with credentials unset |
| `python3 scripts/sync_design.py --check` | passed; 2 artifacts and 18 color tokens checked |
| `git diff --check 16af3b4` | passed |
| targeted `rg` of `.output/public` for calendar DB/reminder implementation, `pg`/`pg-pool`, credential names, and PostgreSQL URLs | no matches |

## Preserved failure/diagnostic history

- The first focused-PG invocation was blocked by the local sandbox with `connect EPERM 127.0.0.1:55433`; the permitted retry against the assigned isolated database passed. This is an execution-permission constraint, not an application failure.
- The first Playwright invocation was likewise blocked from binding `127.0.0.1:3100`; the permitted retry passed.
- Passing browser runs still emitted the pre-existing `ResizeObserver loop completed with undelivered notifications`, intentional aborted-request (`ECONNRESET`) diagnostics from the resilience test, and the existing router `notFound` warning. None caused a test failure or was established as a new T10 regression.
- A broad textual `node:` scan is not a valid bundle-boundary oracle: it matched minified variable-property text (`node:n`) in framework assets. The targeted server/dependency/credential scans above are the evidence used for this verdict.

## Scope stop condition and remaining risk

This PASS proves T10a only: local PostgreSQL, real worker behavior, browser behavior, and a stubbed Discord transport. It does **not** prove provider acceptance, a real scheduled Discord DM, receiver delivery, or provider-side failure receipt. Those remain T10b; therefore the parent issue/T10 as a whole must remain open and must not claim real-provider completion.

The verifier made no application or test edits. The working tree remains intentionally uncommitted; the new screenshots and existing task artifacts still need normal staging/review by the main owner.
