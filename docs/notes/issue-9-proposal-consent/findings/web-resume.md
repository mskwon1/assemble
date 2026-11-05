# Web implementation findings

- Date: 2026-11-05
- Scope: proposal focus route, T08 proposal entry, home request area, proposal/final display labels, generated route tree.

## Implemented

- The host can select a submitted common KST window, review calculated end and capped response deadline, then create a proposal with retry-stable command identity.
- The focus route handles current, final, stale, forbidden, unavailable, and load-failure views. Pending mutations and pre-hydration lock state-changing controls.
- Agreement, explicit re-coordination, and deadline changes retain their input on error and reuse command IDs for identical retries.
- Home keeps recruitment and availability requests visible if its independent proposal-request query fails, with an area-specific retry.

## Verification

- `pnpm typecheck` passed.
- `pnpm lint` passed.
- `git diff --check` passed.
- Browser evidence: `pnpm playwright test tests/e2e/proposals.spec.ts` passed 7/7; the full Playwright suite passed 56/56 after the proposal candidate control was given distinct selectors from the T08 availability list.
- Production evidence: `pnpm build`, `pnpm verify:production`, and `python3 scripts/sync_design.py --check` passed. A scan of `.output/public` found no `pg` or Node built-in imports.
- `tests/e2e/proposals.spec.ts` defines real PostgreSQL/browser coverage for host proposal → unanimous final, explicit re-coordination → stale link, expiry and terminal cancellation, KST/mobile/keyboard behavior, leave-then-deadline-extension finalization, and response-loss retry without duplicate proposal records or notification work.

## Remaining validation

- Browser/PG acceptance has run: proposal coverage passed 7/7 and the full Playwright suite passed 56/56. `currentProposalId` is now exported by the backend summary.
- The independent verifier identified missing direct evidence for same-KST-instant cross-zone proposal/deadline mutation, blocked hydration, nonparticipant/departed route access, three-person agree withdrawal, both pending/final UI cancellation links, and explicit SSR/reload/client-navigation coverage. These require the assigned follow-up E2E expansion before a completion claim.
