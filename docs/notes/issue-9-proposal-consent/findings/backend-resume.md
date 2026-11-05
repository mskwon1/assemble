# Backend resume findings

## Implemented

- Added proposal and response persistence with migration `0008_proposals`.
- Added proposal creation, response, deadline extension, current proposal reads, request listing, notification handlers, and the shared unanimous-finalizer.
- Extended event summaries with proposal/final phases and the current proposal pointer. Leaving a proposed event re-evaluates unanimity; cancellation closes a pending proposal.

## Verification

- `TEST_DATABASE_URL=...:55433 ... pnpm test tests/proposals.integration.test.ts` — 8 passed, including expired completed input, reject/reopen, receipt replay, leave final, rollback, strict time input, terminal proposal views, and request expiry update.
- `TEST_DATABASE_URL=...:55433 ... pnpm test` — 123 passed.
- `pnpm lint`, `git diff --check`, and `pnpm typecheck` — passed.

## Remaining test gap

- The suite does not yet exhaust every concurrent interleaving or all six outbox state variants in a proposal-specific case. Existing availability coverage exercises the same six-state expiry-update mechanism; proposal coverage verifies scheduled/retry-wait preservation and rollback.
