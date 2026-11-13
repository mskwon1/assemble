# D02a implementation verification v2 R1 — 2026-11-13

## Verdict

**PASS — D02a meets its local implementation and automated acceptance gate.**

This is an independent v2 implementation review. Earlier v1 contract-review
failures remain historical records and were not treated as evidence of this
result. Actual Discord-provider validation remains D02b.

## Acceptance trace

| Criterion | Result | Fresh evidence |
| --- | --- | --- |
| AC1 commands and bound actions reuse domain work | PASS | The route and worker inject the production registry. Real PostgreSQL tests cover signed ingress, inbox, worker, create/list/join, stale leave, host close, and expected-error SAVEPOINT paths. |
| AC2 validation and capacity | PASS | The adapter uses STRING Steam autocomplete values and validates a positive safe-integer app ID before `createEvent`. Tests cover focused/unfocused autocomplete, 20-item limit, invalid values without writes, and a web/Discord last-seat race. |
| AC3 final vacancy and stale cards | PASS | Fresh domain-edge tests cover two final-vacancy cards racing for one place, a rescheduled stale card, and a host-transfer stale close card. Current proposal and participation assertions remain database-backed. |
| AC4 ephemeral, safe response and link behavior | PASS | Ingress returns type 5 with flags 64; webhook delivery serializes a validated v1 receipt with `allowed_mentions.parse=[]`. Tests cover invalid canonical origins, Korean fallback, binding purpose/source checks, activation/retirement, retry without a valid message ID, and malformed receipts. |

## Contract checks

- `discord_interaction_action_bindings` migration 0014 adds nullable compatibility fields while new issuance requires purpose, scope, source inbox and activation. The migration test recreated the database and reran it successfully.
- Component admission reads purpose and payload only from the binding, writes that purpose to inbox `command_name`, verifies actor/message/guild/channel, and defaults the component allowlist to empty. A slash name cannot become a component purpose.
- Worker rechecks an activated live binding under lock, atomically consumes it before business execution, preserves a committed receipt for crash recovery, and fences delivery activation/retirement with the inbox lease.
- The production adapter passes the same caller-owned `PoolClient` to event commands. Its SAVEPOINT rolls back expected `EventError` placeholders but leaves a friendly receipt; unexpected SQL rolls back claim, domain work, receipt, and event command.
- The registration CLI is preview-only by default and PATCHes/POSTs only its managed root command when `--apply` is used. Its manifest puts required options before optional ones and exposes Steam title lookup as a STRING autocomplete option.

## Fresh commands and results

- `TEST_DATABASE_URL=…@[::1]:55433/game_schedule_test pnpm exec vitest run tests/migrate.integration.test.ts` — **2/2 passed**; fresh migration application and rerun.
- `TEST_DATABASE_URL=… pnpm test` — **41 files / 322 tests passed**. This includes core interaction, receipt/lifecycle, recruitment, command-registration and edge-race regressions. Durable log: `/private/tmp/d02-v2-verifier-backend.log`.
- `CI=true TEST_DATABASE_URL=… PLAYWRIGHT_JSON_OUTPUT_NAME=/private/tmp/d02-v2-verifier-browser.json pnpm exec playwright test --retries=0 --reporter=line,json` — **118 expected / 0 unexpected / 0 skipped / 0 flaky** in 95.04 seconds. Durable log and JSON: `/private/tmp/d02-v2-verifier-browser.log`, `/private/tmp/d02-v2-verifier-browser.json`.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`, `python3 scripts/sync_design.py --check`, and `git diff --check` — passed. The production verifier stopped its local servers cleanly.

## Residual observations

- The Vite browser run logged the existing development `ResizeObserver` warning during FullCalendar rendering. It did not create a failed, skipped, or flaky assertion.
- D02b is still required for real Discord command registration, public HTTPS ingress, Discord-side autocomplete/cards/buttons, and end-user result comparison. No provider request was made during this review.
