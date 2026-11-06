# T13 independent implementation verification — R1

- **Date**: 2026-11-06
- **Verdict**: **PASS**
- **Scope**: PRD AC1–AC4, TDD §6/§9, WEB-CONTRACT, migration, server boundary, browser flow, regression checks.

## Independent execution environment

All database and browser runs below used only `postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test`, the separate IPv6-loopback temporary PostgreSQL container. The existing IPv4 test database and the development database were not used. The test-only URL parser continued to require the fixed test database name, port, and loopback host.

## Acceptance evidence

| Criterion | Direct evidence | Verdict |
| --- | --- | --- |
| AC1 — current participant, explicit acceptance, exactly one current host | `tests/host-transfer.integration.test.ts` requests from the current host, rejects non-host/self/non-current targets, accepts only the stored target participation, verifies the former host is ordinary and can later leave. `tests/e2e/host-transfer.spec.ts` verifies detail → home request → keyboard accept → new-host controls → former-host leave through session, PG, and server functions. | Met |
| AC2 — stale/reject/cancel/leave/rejoin and races | Target/replacement/rejoin/cancelled-request cases and exact receipt payload conflicts are asserted by the command tests. `host-transfer-races.integration.test.ts` forces accept/leave and replacement/old-accept lock order with separate connections and `pg_blocking_pids`. The browser suite verifies exact stale URLs, rejection, forbidden privacy, and whole-cancelled requests have no response controls. | Met |
| AC3 — former host leaves; no hostless flow | Command and browser tests reject pre-transfer host leave, allow former-host leave after acceptance, and display whole-cancel guidance when the host has no candidate. | Met |
| AC4 — scheduling data and notifications survive transfer | The five-shape matrix covers uncoordinated/open, availability/closed, proposed/closed, final/closed, and final/open; it compares phase/recruitment/current IDs, rounds, proposals, votes, participant version, and reminder rows. Worker tests use the actual notification registry with a local HTTP stub to assert stale transfer fencing, terminal-history preservation, HTTP-zero stale jobs, and current-host recipient/generation re-resolution. | Met |

## Fresh verifier commands

| Command | Result |
| --- | --- |
| `TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec vitest run` | **29 files / 202 tests passed**, exit 0. Log: `/private/tmp/t13-verifier-backend.log`. |
| `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test` | **85 tests passed**, exit 0. Log: `/private/tmp/t13-verifier-e2e.log`. This starts a fresh CI-mode server on 3100. |
| `pnpm typecheck` | Passed, exit 0. Log: `/private/tmp/t13-verifier-typecheck.log`. |
| `pnpm lint` | Passed, exit 0. Log: `/private/tmp/t13-verifier-lint.log`. |
| `pnpm build` | Passed, exit 0. Log: `/private/tmp/t13-verifier-build.log`. |
| `pnpm verify:production` | Passed, exit 0. The built server started and stopped cleanly for both checks. Log: `/private/tmp/t13-verifier-production.log`. |
| `git diff --check` and `python3 scripts/sync_design.py --check` | Passed. |

## Boundary and presentation checks

- Inspected the generated client bundle after the verifier build: no match for Node networking/crypto module markers, `pg` protocol marker, PostgreSQL URLs, Discord bot token name, or Better Auth secret name.
- Inspected final 360px request, enabled response, and stale-error screenshots. The response uses Korean shared status labels, the compact heading remains on one readable line, and the request dialog has a labelled target selector and visible keyboard focus.
- The transfer route is root-level at `/parties/$eventId/transfers/$transferId`; its server wrapper loads the database module through `createServerOnlyFn`. Stored target/current-host ACL is enforced by the module, not the UI.
- `0009_host_transfers` is recorded in the Drizzle journal, the migration integration test drops the new table before its parent tables and asserts ten journal rows, and the existing accepted ADR bodies have no diff.

## Observed non-failing diagnostics

The full browser log includes intentional failed-fetch output from lost-response recovery tests, `ResizeObserver` development warnings, and the pre-existing root-route not-found warning. The relevant browser assertions completed successfully; these diagnostics did not produce a test failure or an unchecked host-transfer state.

## Gaps and follow-up

- Local worker tests use a controlled Discord HTTP stub. They do not claim real Discord DM delivery; existing real-provider validation remains a separate T10b/operational condition.
- The historical `findings/backend.md` retains an earlier “wider matrix has not yet run” snapshot. Later `backend-tests.md`, `VERIFICATION.md`, and this report contain the final matrix result. Retain the snapshot as chronology or label it historical before final handoff so it is not read as a current gap.
