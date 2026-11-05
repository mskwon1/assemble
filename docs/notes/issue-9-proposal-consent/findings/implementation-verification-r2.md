# T09 implementation independent verification — round 2

- **Date**: 2026-11-05
- **Verifier**: `t09_final_verifier_r2` (independent of implementation)
- **Target**: all uncommitted T09 changes on base `de1c488`
- **Verdict**: **PASS** — all PRD AC1–AC5 and the TDD/WEB-CONTRACT direct-evidence gaps from round 1 have current, reproducible evidence. This verdict does not claim real Discord-provider delivery or out-of-scope T10/T12 work.

## Acceptance criteria and evidence

| Criterion | Verdict | Direct evidence |
| --- | --- | --- |
| **AC1** — only the host can propose from the current completed round; the common window, future 30-minute start, fixed duration, and host agree are enforced | PASS | `tests/proposals.integration.test.ts` covers completed-expired availability, incomplete submissions, host auto-agree and solo final. `tests/proposals.acceptance.integration.test.ts` makes a departing participant causally block the target window and proves the target becomes proposable only after departure; it also rejects non-host, off-slot, past deadline, and post-start deadline input. `proposals.ts` locks the event then recalculates the current roster/window before insert. |
| **AC2** — final requires unanimous current participants; minimum is advisory; result/receipt reflect final phase | PASS | Real-PG proposal tests cover 2/3 participant agreement, solo final, and leave-triggered final with replayable final receipt. The shared finalizer counts only `left_at IS NULL` participants and is called by propose/agree/leave/deadline. Browser flow verifies host proposal → LA guest agree → final. |
| **AC3** — explicit reject (including an existing agree and post-expiry/start host recovery) creates a usable draft-only round and rejects stale/expired input | PASS | Real-PG reject test proves new current round, draft-only copy, no submitted ranges and stale-answer rejection. Boundary tests prove strict 24-hour/start equality, post-lock clock rejection, and host recovery after both deadline and start. Browser tests cover already-agreed participant re-coordination, expiry agree disablement/reject availability, nonparticipant/departed routes, pending/final cancellation terminal routes, KST UTC/LA persistence, identical lost-response retry, hydration lock, 360px keyboard/dialog, direct SSR/reload/client navigation. |
| **AC4** — locks, races, exact receipts, post-transition values, and rollback are coherent | PASS | Real-PG boundary tests compare each fulfilled concurrent command to its stored receipt, require no receipt for failed commands, validate resulting final/rejected/cancelled states, semantic uniqueness, duplicate exact replay, and transaction rollback of event pointers/domain/outbox/receipt. Acceptance test blocks an agree behind the event lock then expires the deadline before release, proving the post-lock clock check. |
| **AC5** — request/confirmation outbox is transactionally coupled, preserves recovery state, worker blocks invalid sends, and current-home tasks exist | PASS | Real-PG tests preserve all six recoverable delivery states exactly (attempt/cycle/next/first/last/lease token/expiry), revive only current unanswered `cancelled/expired`, and leave delivered/permanent/other-cancelled/answered/departed/old-proposal rows untouched. Rollback leaves no proposal/vote/job/receipt and domain command makes no HTTP call. Rejected proposal request is cancelled before worker send. The corrected lock-order tests prove both confirmation cases: final→leave retains three historical semantic-unique rows but the real production handler sends only the two current recipients and cancels the departed one as `stale_confirmation`; leave→final inserts exactly two current rows. `listProposalRequests` and `src/routes/index.tsx` render current outstanding proposal tasks with a retry state. |

## Round-1 gaps reconciled

1. **Timezone proposal/deadline form values** — PASS: UTC and `America/Los_Angeles` each fill real proposal and deadline forms; DB assertions match `2099-11-06T12:00:00.000Z` start, `14:00:00.000Z` end, and `11:30:00.000Z` deadline.
2. **Hydration, authorization, terminal screens** — PASS: blocked-script SSR keeps proposal controls disabled; active nonparticipant/departed user routes expose no mutation controls; pending and final cancellation URLs are terminal.
3. **Already-agreed re-coordination** — PASS: a guest agrees, uses the displayed re-coordination action, reaches a new usable availability round, and the old proposal is stale.
4. **Deadline recovery preservation/exclusions** — PASS: six recoverable states preserve lease/attempt/cycle fields; expired-only current unanswered recovery and all required exclusions are checked against real rows.
5. **Current-roster common window** — PASS: a conflicting participant blocks the target time before leave and the same host proposal succeeds afterward.
6. **Race outcomes / receipt / outbox causality** — PASS after correction. The original new test incorrectly asserted two *historical* confirmation rows for a `Promise.all` race. That was an order-sensitive oracle: if finalization wins before a member leaves, three historical rows are correct and the worker must cancel the departed recipient. The replacement forces both lock orders and asserts current-recipient semantics, exact receipt replay, semantic uniqueness, and real worker behaviour.

## Fresh executed gates

- `pnpm typecheck` — PASS.
- `pnpm lint` — PASS; `0 warnings and 0 errors` across 95 files.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm vitest run tests/proposals.boundaries.integration.test.ts` — PASS; 1 file / 6 tests.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test` — PASS; 20 files / 138 tests. (The pre-correction independent run was 20 files / 137 tests.)
- `pnpm test:e2e` — PASS; 59 tests executed on the local authenticated browser/real test-PostgreSQL paths. The dev server emitted non-fatal `ResizeObserver` and aborted-request diagnostics; Playwright did not report a failed test.
- `pnpm build` — PASS; client, SSR, worker, and Nitro output generated.
- `pnpm verify:production` — PASS; both local production smoke servers started and stopped cleanly.
- `python3 scripts/sync_design.py --check` — PASS; 2 artifacts / 18 color tokens.
- `git diff --check` — PASS.
- Production public-bundle import scan for `pg`, `node:`, `fs`, `path`, and `crypto` module imports/requires — PASS; no matching import/require forms in `.output/public`. Incidental minified identifiers were not treated as imports.

## Scope and limitations

- This verifies only T09. Calendar/reminders (T10), post-final rescheduling (T12), and actual external Discord-provider success are not claimed.
- Notification worker evidence uses the production handler/worker with a fixture Discord adapter; it proves dispatch eligibility/cancellation and does not prove a real Discord API delivery.
- The original workspace at `/Users/nhn/Desktop/git/game-schedule-arrange` contains unrelated historical WIP. This isolated worktree contains the T09 implementation, resume bookkeeping, and bot-research documentation; this verdict is limited to the T09 source, migration, tests, and notes inspected above.
