# T12 backend slice findings

- `rescheduleEvent` takes an event lock before examining the active actor, normalized command receipt, current final proposal, or current host participation.
- The new proposal keeps the old proposal's `sourceRoundId`, but it does not consult old availability ranges. It records only the current host's `agree` response and lets the existing unanimous finalizer settle a solo event.
- Old proposal rows, responses, final status, and timestamps are retained. Before creating request jobs for the new proposal, recoverable old `proposal-request.v1`, `event-confirmed.v1`, and `schedule-reminder.v1` outbox rows are cancelled with leases cleared; terminal and delivered rows are untouched.
- The deadline uses a single command-time capture, bounded by 24 hours and the new start. The new start must be an offset ISO future 30-minute instant, be different from the old final start, and fit the existing event period including duration.
- `git diff --check` and targeted `oxlint --deny-warnings` pass. The two real-PostgreSQL smoke cases are authored but unexecuted: the sandbox denied loopback access, and the required escalated execution was rejected because the test reset truncates the shared test schema.
- Whole-project typecheck is currently blocked by three errors in the concurrently owned `src/components/scheduling/reschedule-dialog.tsx`; this backend slice itself is lint-clean.
