# T09 web acceptance R1 fixes

- **Date**: 2026-11-05
- **Scope**: `tests/e2e/proposals.spec.ts`, terminal-cancellation confirmation copy
- **Result**: The browser evidence gaps identified in `implementation-verification-r1.md` are covered by real PostgreSQL, authenticated-browser, and Server Function paths. The cancellation confirmation now accurately states that reopening is unavailable.

## Added or corrected browser evidence

| Contract | Direct browser assertion |
| --- | --- |
| KST proposal and deadline are timezone-independent | A UTC host and an `America/Los_Angeles` host each use the actual proposal and deadline-change forms. Both persist `starts_at=2099-11-06T12:00:00.000Z`, `ends_at=2099-11-06T14:00:00.000Z`, and `deadline_at=2099-11-06T11:30:00.000Z` after entering the same KST wall-clock values. |
| SSR/no-JS mutation safety | A page with all script requests blocked retains disabled proposal input and submit controls; a normal hydrated page enables the same input and completes the proposal path. |
| Proposal authorization | Both an active nonparticipant and a participant who left through the actual party UI see the forbidden proposal state and no proposal mutation actions. |
| Re-coordination after agreement | In a three-person pending proposal, one guest agrees first, then uses their displayed re-coordination action. The browser reaches the new availability round with enabled input; the former proposal is stale. |
| Terminal cancellation | The host uses the actual party-detail cancellation confirmation for both a pending and a final proposal. Each old proposal URL is terminal and has no response, re-coordination, or deadline mutation action. |
| Proposal route delivery | An authenticated participant opens the proposal by direct URL, reloads it, and then reaches the identical URL using the party-detail client-side link. |

The pre-existing same-command retry/lost-response and 360px keyboard coverage remain in the suite.

## Follow-up copy correction

`src/routes/parties/$eventId.tsx` now says “전체 취소 후에는 다시 모집을 열 수 없어요.” in the actual whole-cancellation confirmation. This is a copy-only correction: it matches terminal cancellation behavior and does not change the command or state transitions.

## Executed verification

- `pnpm exec playwright test tests/e2e/proposals.spec.ts` -> **10 passed** (13.8s).
- `pnpm test:e2e` -> **59 tests executed, exit code 0**.
- `pnpm typecheck` -> passed.
- `pnpm lint` -> passed, 0 warnings/errors.
- `git diff --check` -> passed.

After the copy-only follow-up, `pnpm typecheck`, `pnpm lint`, and `git diff --check` passed again. Browser and database validation was intentionally not rerun because the isolated execution lease had moved to the backend lane.

The Vite development server emitted pre-existing `ResizeObserver` and aborted-request diagnostic logs during browser execution; Playwright reported no failed tests in the passing run.
