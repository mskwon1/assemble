# T10a source review

- **Scope:** application-source review relative to `16af3b4`; no source edits, database, build, or E2E execution.
- **Files reviewed:** 8 — `calendar.ts`, `reminders.server.ts`, `proposal-transitions.server.ts`, `service.ts`, `notifications.ts`, `calendar.functions.ts`, `calendar.tsx`, and `styles.css`.
- **Static check:** `git diff --check 16af3b4` passed. The separate backend evidence records typecheck/lint success; this review did not rerun runtime validation.

## Findings

### MEDIUM — terminal proposal-request failures are erased during finalization

- **Location:** `src/modules/events/internal/proposal-transitions.server.ts:13-15`
- **Issue:** `cancelRequests` changes every non-delivered/non-cancelled proposal request to `cancelled`. That includes `failed_terminal`, replacing the terminal state and its provider failure code with `proposal_finalized`.
- **Impact / root cause:** ADR-0002 requires already-delivered notifications and failure history to remain available. T10's new leave and full-cancel paths correctly preserve terminal failures, but this adjacent finalization path does not, producing inconsistent and misleading notification history.
- **Fix:** cancel only recoverable/unresolved states (including `leased`, while clearing its lease token), or at minimum explicitly exclude `failed_terminal`. Preserve `delivered` and `failed_terminal` rows and their failure data. Add/retain a regression assertion for a terminal proposal-request failure finalized by a unanimous vote.

## Source checks with no finding

- The calendar query derives the actor from the authenticated server function, performs an active-member check, validates offset-bearing instants and the 93-day bound, returns only current final overlaps, and omits delivery/provider/private availability data.
- Reminder scheduling is invoked from the locked finalization transaction, uses one captured `now` with strict-future offsets, and relies on the outbox unique key for idempotence. Leave and whole-event cancellation fence recoverable leased jobs; the handler rechecks current event/proposal/participation/start state before delivery.
- The current handler includes the same-event proposal join and uses fixed reminder-class wording (`하루 전 알림` / `1시간 전 알림`) with KST timestamps, avoiding a false claim about elapsed retry delay.
- The calendar client uses KST display, Monday-first FullCalendar configuration, latest-request gating, visible loading/error/empty states, and read-only event links. The server-only dynamic import keeps `pg`/database code out of the browser-facing wrapper.

## Runtime gap

This review does not establish PostgreSQL transaction behavior, worker/lease interleavings, client bundle contents, or browser accessibility/responsiveness. Those require the separately assigned integration, browser, and independent-verifier evidence.

## Resolution recheck — 2026-11-05

- **Resolved:** `src/modules/events/internal/proposal-transitions.server.ts:15-16` now limits proposal-request cancellation to the six recoverable outbox states. It continues to fence `leased` work, while preserving `delivered`, `failed_terminal`, and already-cancelled history.
- **Regression present (not executed by this source-only recheck):** `tests/calendar-reminders.integration.test.ts:64-65` marks a request terminal with `dm-blocked`, finalizes the proposal, and asserts that its terminal state/code remain while a recoverable request becomes `cancelled` with `proposal_finalized`.
- **Web delta approved:** `src/routes/calendar.tsx:88-110` keeps `initialView` constant and routes view changes through the imperative API. Initial mobile selection and breakpoint transitions therefore no longer depend on changing an initialization-only FullCalendar prop; user-selected view remains stable inside a breakpoint.

## Recommendation

**SOURCE APPROVE.** The original MEDIUM finding is resolved in source and has a matching regression assertion. Runtime verification remains pending and is not implied by this approval.
