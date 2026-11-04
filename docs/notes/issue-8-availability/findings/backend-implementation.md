# T08a backend implementation findings

- **Date**: 2026-11-05
- **Scope**: T08a availability command, query, persistence, and outbox behavior.

## Contract alignment

- ADR-0002's narrow extraction is implemented in `src/modules/events/internal/command.server.ts` for actor, transaction, receipt, and result handling, and `src/modules/events/period.ts` for KST week/month period calculation. `service.ts` reuses those modules instead of keeping a second receipt implementation.
- Availability storage uses one response per round/participation plus separate draft and submitted ranges. Draft writes update `draft_updated_at`; submitted empty ranges remain an explicit response.
- Current query is a typed union: current participants receive only their ranges plus participant submission status and aggregate candidates; stale and nonparticipant callers receive distinguishable typed states without raw ranges.
- Submission counting and candidate calculation use only active participations. Deadline extension updates pending request expiry while preserving state/cycles, and revives only expired cancellations.
- Range admission is limited to ISO calendar validity, 30-minute boundaries, ordering, and selected-period containment. Past ranges remain storable; common candidates trim to the next future half-hour.
- Availability reads now use a narrow `REPEATABLE READ` transaction so actor, participant state, ranges, and aggregate response data share one snapshot. The transaction is not read-only because the existing active-member check takes a key-share lock.
- A current availability view is returned only for an availability-phase event with an unclosed current round. Cancelled/closed rounds return no availability view. Current participant status includes member ID, Discord-derived display profile, host identity, and submitted state; the response includes only the actor's raw ranges. Action flags represent current phase/round/deadline conditions.
- Deadline extension updates `expires_at` for every recoverable, unsubmitted request state: scheduled, retry-wait, readiness/provider pauses, unsupported-kind blocks, and active leases. It preserves delivery/cycle/lease fields and separately revives only expired cancellations. The notification worker re-reads the locked leased row's expiry after its existing provider-control lock so a concurrent extension cannot be cancelled using the stale claim snapshot.
- Period replacement, participant leave, and event cancellation now invalidate every availability request state except delivered and already-cancelled records. Each invalidation clears lease token/expiry, preventing a late worker acknowledgement from changing the cancelled row. An already-started provider request cannot be withdrawn; its external-send boundary is intentionally outside the outbox-state guarantee.

## Verification evidence

- Prior source verification completed with typecheck, lint, pure range tests, fake-PostgreSQL migration/availability tests, full project tests, and production build passing.
- The independent acceptance lane subsequently reported its expanded actual-PostgreSQL availability suite passing 12/12 before the final past-range admission clarification and query-DTO completion. A later verifier reproduced a paused-provider deadline-extension gap, and final static review found incomplete invalidation state lists. Both source corrections await independent acceptance rerun.
