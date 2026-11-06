# D04 causal PostgreSQL test authoring

- **Date**: 2026-11-06
- **Scope**: state/service behavior tests only. This is not the independent implementation-verifier verdict.

## Added behavior checks

- A current, scheduled binding is the only source of a detail link. A terminal remote state becomes `ended` without a link; an older proposal binding is not shown after the event moves to a newer proposal.
- Manual adoption rejects a Discord event URL from another guild and records the exact configured-guild target, requesting administrator, and ownership acknowledgement for an allowed request.
- Recreate is expected to refuse both an active lease and a past proposal. This protects the contract’s no-duplicate/no-past-event boundary.
- An administrator can turn publication off even if a replacement environment is invalid; existing create work becomes obsolete and the binding is fenced for cleanup.
- A deleted or terminal binding must not expose restore; it requires explicit recreate with duplicate-risk acknowledgement. A future scheduled mismatch is the restore path. Manual cleanup must fence pending creation before it queues remote cleanup.
- An acknowledged recreate must make a new binding revision and create job while retaining the old unknown attempt receipt, with the release actor and time recorded on that old receipt.

## Execution status

- `pnpm exec tsc --noEmit` — PASS after the worker test syntax fix.
- PostgreSQL execution is intentionally deferred while `/root/d04_transport_worker` holds the exclusive IPv6 test DB lease. The approved target remains `[::1]:55433/game_schedule_test`; no command used the actual development database or the old IPv4 test endpoint.

## Expected implementation gaps exposed by these tests

- At authoring time, `setPublicationEnabled(false)` obtains replacement configuration before it branches, so an invalid future origin is likely to prevent cleanup.
- `requestPublicationAction('recreate')` did not yet enforce current/future/final/no-active-lease eligibility.
- The settings DTO needs to distinguish deleted/terminal explicit recreate from a future scheduled mismatch restore, and cleanup must fence a pending create. These assertions deliberately remain strict until the owner corrects the behavior.

## Added race checks

- A deferred remote create is held outside the worker transaction while the real `cancelEvent` command commits. When the late remote ID arrives, it must be recorded and queued for cleanup rather than reviving the cancelled application event.
- A new binding for a later final proposal must not POST while an earlier binding for the same event has an unresolved cleanup job. The test observes the attempted create job become blocked with `predecessor_cleanup_pending`.
- The two application-command orders are exercised with a real `answerProposal`: disabling first leads to final application state with no publication binding; finalizing first then disabling fences the binding and queues cleanup.

The final PostgreSQL run used only the approved task-created IPv6 database:

```sh
TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' \
  pnpm exec vitest run tests/discord-events-state.integration.test.ts tests/discord-events-races.integration.test.ts
```

It passed **2 files / 14 tests**. This includes the controlled two-transaction finalization/disable order, expired-lease late same-ID receipt, deleted-state explicit recreate, future mismatch restore, and the recreate audit release/retention assertion. It does not replace the separate worker recovery regression or the independent implementation-verifier pass.

## AC03 real-command preservation regression

The state suite now contains an AC03 regression that starts with a real finalized recruitment and a scheduled Discord binding with a provider event ID. It invokes application commands, rather than changing the event lifecycle with fixture SQL, in this order:

1. Host reopens the final recruitment; a new ready participant accepts the current final time and fills the final slot.
2. An existing ordinary participant leaves.
3. The host requests transfer to a current participant; that participant accepts; the former host leaves.

The observation takes a finalized baseline, then compares it after the refill, ordinary leave, transfer acceptance, and former-host leave. Every comparison covers the full event binding list (binding ID, provider event ID, desired `scheduled` state, and desired payload), the current proposal ID and exact start/end timestamps, plus the event-wide `create` and `cleanup` job counts. Host identity and active-participant count are asserted separately at each step. This prevents a later command from hiding an intermediate binding mutation or a duplicate binding/job from escaping a single-binding aggregate.

Fresh validation used only the approved IPv6 container database:

```sh
TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' \
  pnpm exec vitest run tests/discord-events-state.integration.test.ts

TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' \
  pnpm test
```

Results: **11/11** owned state tests passed; full regression suite **33 files / 253 tests** passed. The run emitted existing pg 9 deprecation warnings about concurrent `client.query()` calls, but no test failure. The AC03 path has no remaining service-command coverage gap in this test file.

`pnpm exec tsc --noEmit` also passed after the AC03 fixture and snapshot types were tightened.
