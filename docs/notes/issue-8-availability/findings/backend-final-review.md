# T08a final source review

- **Date**: 2026-11-05
- **Scope**: final availability deadline-extension correction and its T08a interactions. T08b web work is out of scope.
- **Method**: static review of the final dirty source and tests. The acceptance lane exclusively owns the test database, build, and browser port, so this review did not execute runtime commands.

## REQUEST CHANGES

### HIGH — period replacement and participation leave leave paused request jobs alive

- `src/modules/events/availability.ts:162-163` closes the old round but cancels only `scheduled`, `retry_wait`, and `paused_readiness` availability requests. `src/modules/events/service.ts:81-82` uses the same restricted state set for a leaving participant and whole-event cancellation.
- A request in `paused_provider`, `blocked_unsupported_kind`, or `leased` is therefore not terminated when its round is replaced, its participant leaves, or the event is cancelled. This violates the accepted T08 contract that period replacement terminates prior requests and the product rule that closed/invalidated requests do not remain active.
- The provider handler is not a sufficient fallback. A paused-provider job is not automatically reevaluated, and `requeueBlockedNotification` returns `false` on the stale handler result without converting it to `cancelled`. The stale job can remain visible to operations until its original expiry. A leased job can also continue through the already-prepared external-send path.
- Update the invalidation path to explicitly cancel all not-yet-delivered availability request states, including paused/blocked/leased, while preserving cancellation/audit data. Ensure a lease invalidated before delivery cannot later be marked delivered. Add real-PG cases for period replacement and participant leave from `paused_provider` and `blocked_unsupported_kind`, plus the leased interleaving boundary. External sends already begun cannot be withdrawn, so test and document that narrow limitation instead of leaving the DB job live.

## Confirmed final correction

- `setAvailabilityDeadline` now updates `expires_at` for all redispatchable availability-request states and only revives `cancelled` jobs whose reason is `expired` (`src/modules/events/availability.ts:142-147`). Delivered, terminal, and other cancelled jobs are preserved.
- `prepare` retains provider-control then outbox locking and re-reads the leased row's current expiry before cancellation (`src/modules/notifications/service.ts:75-79`). This repairs the stale claimed-job expiry path without resetting the lease or delivery cycle.
- No secrets, unguarded external calls, `console.log`, `as any`, or TypeScript suppression directives were found in the modified source scope. `git diff --check` succeeds.

## Evidence boundary

- Earlier acceptance evidence reports 14 actual-PG availability tests and 110 total tests passing before this final correction. It does not prove the required period/leave paused-state invalidation or leased interleaving behavior. A fresh verifier should run those cases after the HIGH issue is repaired.

## Final re-review

**APPROVE — static source review.**

- The prior HIGH is repaired. Period replacement now cancels every non-delivered, non-cancelled availability request and clears its lease metadata (`src/modules/events/availability.ts:162-163`). Participant leave and whole-event cancellation apply the same invalidation boundary, while preserving `event-cancelled.v1` itself (`src/modules/events/service.ts:81-82`).
- A late provider acknowledgement cannot change a pre-send invalidated job to delivered. All completion writes require both the original lease token and `state='leased'`, while invalidation clears the token and changes the state (`src/modules/notifications/service.ts:64-67`; event invalidation above).
- The deadline repair still preserves state, failure information, delivery-cycle count, and active lease while changing only expiry (`src/modules/events/availability.ts:142-147`). The worker locks provider control first, then locks and re-reads the active lease before expiry handling, so this command does not introduce the previous stale-claim race (`src/modules/notifications/service.ts:75-79`). No event lock is acquired by the worker, so the event-command `event → outbox` lock order is not reversed.
- The unavoidable boundary is now explicit in TDD: an HTTP send already begun cannot be recalled, but a job invalidated before delivery cannot later be persisted as delivered (`docs/notes/issue-8-availability/TDD.md:54`). This is a constrained external side effect, not a fallback that masks failed invalidation.

Acceptance evidence is separate from this static review. Its findings record says it added state-preservation and leased-race cases, but the fresh independent verifier must run those cases and the complete gate before merge.
