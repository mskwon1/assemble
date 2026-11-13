# D01a implementation verification R1 — 2026-11-13

## Verdict

**FAIL — D01a's whole acknowledgement-deadline contract is neither implemented nor proved.**

The receiver has strong coverage for signature/scope/replay binding, durable
execution, worker recovery, token handling, delivery isolation, and the actual
HTTP route.  However, `IMPLEMENTATION-CONTRACT.md` requires one budget that
covers body read, pool acquisition, SQL, and locks, with a response before that
budget.  The current implementation can return after the configured budget has
already elapsed.  Its passing "no late commit" test is useful but insufficient:
it proves rollback after a late check, not a timely HTTP acknowledgement.

## Acceptance evidence

| Acceptance area | Result | Direct evidence |
| --- | --- | --- |
| Raw signature, PING, request/body rejection, real route | PASS | `tests/discord-interactions.integration.test.ts` and `tests/discord-interactions-http.test.ts` passed in the fresh focused run.  The latter starts a fresh local server and observes a signed PING plus a bad-signature `401`. |
| Actor/scope and replay identity | PASS | Ingress validates configured guild/channel and active actor; the digest includes actor, guild/channel, command/payload, and `sourceMessageId` (`src/modules/discord/interactions.server.ts:185-218`).  Focused tests cover changed actor/scope and changed DM message. |
| Durable execution, receipt, crash/reclaim/fence | PASS | `claim` leases only due rows; `execute` revalidates actor/scope/binding before handler work and fences its receipt update (`src/modules/discord/interactions.server.ts:265-305`).  The fresh suite includes committed-receipt recovery, caller-owned command rollback, and stale delivery-fence tests. |
| Token expiry/AAD/no plaintext | PASS | AES-256-GCM binds `${applicationId}:${interactionId}` as AAD and `interactionCreatedAt` establishes the fixed 15-minute expiry.  Focused tests include snowflake expiry and AAD/key/expiry-cleanup cases. |
| Webhook retry/isolation and independent loops | PASS | Delivery uses a timeout below its 60-second lease and keeps interaction webhook failures separate from bot provider controls (`src/modules/discord/interactions.server.ts:317-330`); focused tests cover hanging, 429, 401/404, stale fencing, and both worker-loop directions. |
| Whole ACK deadline, including acquire and cumulative SQL | **FAIL** | Blocking defects below. |

## Fresh commands and results

- `pnpm typecheck` — passed.
- `pnpm lint` — passed.
- `pnpm build` — passed.
- `pnpm verify:production` — passed (run with the required elevated local IPC permission; temporary loopback servers started and stopped cleanly).
- `TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm vitest run tests/discord-interactions.integration.test.ts tests/discord-interactions-resilience.integration.test.ts tests/discord-interactions-http.test.ts tests/discord-interactions-worker.test.ts tests/migrate.integration.test.ts` — **5 files / 37 tests passed**.
- `TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm test` — **37 files / 288 tests passed** in 29.36 seconds.

The first full-suite invocation without `TEST_DATABASE_URL` was an invocation
environment error and is superseded by the successful isolated-DB command
above.  Only `[::1]:55433/game_schedule_test` was used.

## Blocking defects

### HIGH — normal command pool acquisition gets a new full budget after body consumption

At `src/modules/discord/interactions.server.ts:221-224`, the deadline starts
before body consumption.  But the normal command pool at lines 249-252 is
created with `connectionTimeoutMillis: acknowledgementTimeoutMilliseconds`,
rather than `deadlineAt - Date.now()`.  A slowly received but valid body can
therefore consume most of the budget, then pool acquisition can wait another
full configured budget.  The `deadline.aborted` check only happens after that
wait (line 253), so the HTTP response can be late even if no transaction ever
commits.

This directly violates contract line 15's explicit inclusion of pool connection
in the complete sub-three-second budget.

### HIGH — transaction timeout is per statement, not a hard cumulative deadline

`transaction` sets `lock_timeout` and `statement_timeout` once from the
remaining budget, then performs an arbitrary sequence of statements
(`src/modules/discord/interactions.server.ts:161-173`, called at line 258).
Each statement can consume that same timeout.  The final `Date.now()` check
prevents `COMMIT` after expiry, but it occurs only after all prior awaits and
the rollback can itself happen after the ACK budget.  No transaction-wide
server deadline (`transaction_timeout`) or equivalent recomputed remaining
budget fences the sequence.

The current test at
`tests/discord-interactions-resilience.integration.test.ts:191-207` deliberately
adds 8 ms before every query under a 20 ms budget.  It asserts only `503` and
the absence of an inbox row.  It passes because the implementation eventually
rolls back; it does not assert the elapsed time, and so accepts a response well
after 20 ms.

### HIGH — autocomplete has an unfenced SQL wait after the budget-aware acquire

Autocomplete does correctly use the remaining budget for pool acquisition
(`src/modules/discord/interactions.server.ts:238-243`), but immediately calls
`activeMember` at line 244 without a transaction-local timeout, a query
deadline, or a post-query deadline fence.  Its `FOR KEY SHARE` query can wait
on a lock past the same whole acknowledgement deadline before returning an
otherwise successful empty-choice response.

## Required repair and regression shape

Repair the deadline as one monotonic absolute deadline.  Derive remaining time
immediately before **every** blocking phase, use it for connection acquisition,
and enforce it for the entire SQL transaction (by a cumulative deadline rather
than a per-statement allowance, with rollback/cancellation).  If PostgreSQL
`transaction_timeout` is selected, its connection-termination semantics must
be handled by discarding/reacquiring that client; adding it alone is not a safe
repair.  Apply a deadline-aware bounded read to autocomplete as well.  No
completion response may be generated after the deadline.

Add an elapsed-time regression in addition to the existing no-late-commit
assertion.  A reproducible shape is:

1. Configure a deliberately short acknowledgement budget (for example 100 ms)
   and arrange a signed valid request whose body consumes a known portion of it
   or whose pool/row lock remains blocked beyond its remainder.
2. Record `const started = performance.now()` immediately before
   `handleDiscordInteraction`/the local HTTP request; after it resolves,
   assert `performance.now() - started < budget + a small documented scheduler
   tolerance`, response `503`, and no inbox row after the blocked resource is
   released.  The test must fail if the response waits for the full original
   pool timeout or for several sequential SQL waits.
3. Repeat with the injected delayed client used by the current sequential test,
   and with an autocomplete member-row lock.  Assert the elapsed bound in both
   paths, not merely status/no commit.  A normal request still must commit and
   ACK within the same bound.

## Scope and remaining gaps

- D01b (real Discord HTTPS/provider trial) remains intentionally untested and
  is not counted as a D01a failure here.
- The implementation's earlier security-preflight findings for streaming body
  bounds, source-message binding, revalidation, snowflake expiry, receipt
  recovery, and webhook timeout have corresponding source changes and passing
  focused tests in this snapshot.  This R1 failure is the remaining observed
  whole-deadline defect, not a reopening of those repaired findings.

