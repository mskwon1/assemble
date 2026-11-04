# T08 backend acceptance evidence

- **Date**: 2026-11-05
- **Scope**: T08a availability range and PostgreSQL command acceptance checks.
- **Database**: only `postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test`.

## Evidence

- `TEST_DATABASE_URL=… pnpm exec vitest run tests/availability-ranges.test.ts tests/availability.integration.test.ts` — 2 files, 18 tests passed.
- `pnpm typecheck && pnpm lint` — passed; lint reported 0 warnings and 0 errors.
- `TEST_DATABASE_URL=… pnpm test` — 16 files, 114 tests passed.

## Covered behavior

- Draft and submitted responses remain distinct; an empty submission is explicit.
- Strict offset ISO validation, normalization, continuous intersection, and next-half-hour trimming work; old in-period draft ranges remain editable.
- Calls bind to the caller's participation; failed commands roll back their receipt and a reused command detects kind/payload conflicts.
- Exact submissions replay after deadline or period replacement, and concurrent identical submissions create one response/range set.
- Period reset requires complete current-participant responses and no common window, carries overlapping drafts only, closes/cancels the prior round/jobs, and creates current requests.
- A departed participant's old response is excluded from the gate and candidate calculation.
- Deadline changes preserve pending job state/cycles while updating expiry; only expired cancellations revive and delivered jobs remain delivered.
- Deadline changes preserve pending state/failure/cycle/lease metadata for scheduled, retry, readiness/provider pause, unsupported-kind, and leased jobs; terminal and non-expired-cancelled jobs remain untouched.
- A leased delivery that starts before an extension re-reads its row's new expiry before preparing a later job, so the later job is delivered after the original expiry passes.
- A cancelled or closed availability round cannot be read as a current participant or host-action view.
- Period replacement, participant leave, and event cancellation invalidate paused-provider, blocked-kind, and leased availability requests, clearing lease metadata while retaining delivered and pre-existing cancelled jobs. Cancellation notifications themselves remain enqueued.
- An external send already in progress cannot be withdrawn, but its later acknowledgement cannot overwrite the cancelled request state and the next invalidated availability request does not call the provider.

## Findings

Two defects were found by the initial expanded actual-PG run and fixed before final validation: departed submissions were counted as current, and pending request expiry was not updated when a deadline changed. R1 subsequently found that provider-paused jobs were omitted from the expiry update; the state-preservation and leased-race tests above verify the correction. A further cancellation-read defect was also found and fixed: a cancelled event initially returned a current host-action view.

R2 preparation found a related three-state invalidation allowlist omission: period replacement, leave, and cancellation did not terminate paused-provider, blocked-kind, or leased availability requests. The final actual-PG invalidation and in-flight fake-delivery cases above verify its correction.

The two worker-race regressions use explicit deferred start/release handshakes. The expiry-extension case records a three-second original DB expiry, verifies both jobs are leased and that the DB clock is still before it before the public deadline command, then waits until the DB clock has passed that original expiry before releasing the next prepare. This avoids timing assumptions from short polling windows.
