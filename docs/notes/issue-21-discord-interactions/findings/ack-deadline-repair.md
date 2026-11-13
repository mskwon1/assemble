# D01a acknowledgement deadline repair — 2026-11-13

## Root cause

The original acknowledgement path had a deadline only around the request body.
The normal command pool received a new full acquisition timeout after the body,
each SQL statement received the same static timeout, and autocomplete performed
its member lookup with no transaction timeout.  A lock or a sequence of queries
could therefore produce an acknowledgement after the configured budget.

PostgreSQL 17's `transaction_timeout` is the required transaction-wide fence,
but it terminates the backend with SQLSTATE `25P04`.  Treating that error as a
normal rollback leaves `pg` susceptible to a later connection-termination error
on a reusable client.

## Repair

- The ingress path now creates one monotonic `performance.now()` deadline.
- Pool acquisition uses the remaining response budget.
- The database transaction uses a small cleanup reserve before the response
  deadline, then recomputes remaining time before every transaction-local
  timeout setting.  `transaction_timeout` bounds the complete transaction;
  `lock_timeout` and `statement_timeout` bound individual operations.
- Ingress owns its short-lived pool/client, observes client and pool error
  events, and releases a failed client with the caught error so `pg-pool`
  destroys it rather than reusing a backend terminated by `transaction_timeout`.
  Pool shutdown is not awaited on the acknowledgement response path.
- The test-only ingress-client injection seam was removed.  Worker transactions
  continue to call `transaction` with no acknowledgement deadline and preserve
  their caller-owned transaction semantics.

## Regression evidence

`tests/discord-interactions-deadline.integration.test.ts` uses PostgreSQL 17
fixtures with a 250 ms acknowledgement budget and 100 ms scheduler tolerance:

1. an unlocked command commits before the deadline;
2. a 130 ms delayed signed body followed by a locked member row returns `503`
   within the bound and does not commit after release;
3. member and inbox row locks consume the same transaction-wide budget;
4. autocomplete's locked member lookup is bounded; and
5. a refused database connection returns `503` inside the same bound.

The pre-existing resilience regression now also uses a real PostgreSQL row lock
instead of a non-cancellable delayed client wrapper.

## Validation

- `pnpm typecheck` — passed
- `pnpm lint` — passed
- focused interaction/deadline tests — 37 passed
- full `pnpm test` against
  `[::1]:55433/game_schedule_test` — passed (expected OAuth negative-path logs
  and existing `pg` deprecation warnings only)
- `pnpm build` — passed
- `pnpm verify:production` — passed with its required local IPC permission
