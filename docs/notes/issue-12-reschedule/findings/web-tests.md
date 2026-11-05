# T12 web test evidence

- Date: 2026-11-05
- Scope: `tests/e2e/reschedule.spec.ts`

## Coverage

- Host changes a final event while recruitment is open: recruitment closes, only the host's new vote exists, the old proposal remains historical, the old calendar entry disappears, and the new event returns after the other current participant agrees.
- A participant opening the old proposal URL sees the stale-state page and follows the current-proposal link.
- UTC and Los Angeles browsers persist one Korean-time instant and the existing 120-minute duration.
- Stale expected proposal input preserves the modal and value, exposes a Korean error and a latest-state refresh action.
- A lost successful response retries the same POST body without a second proposal, command receipt, or request job.
- SSR, reload, client navigation, pre-hydration lock, 360px keyboard dialog behavior, overflow, and scrollable action reachability are covered.

## Commands and results

- `pnpm exec oxlint --deny-warnings tests/e2e/reschedule.spec.ts && pnpm exec tsc --noEmit` — passed.
- `CAPTURE_UI_EVIDENCE=true pnpm exec playwright test tests/e2e/reschedule.spec.ts --reporter=line` — 5 passed (4.8s).
- `pnpm test:e2e` — exit code `0`; **77 passed (57.0s)**. Full output: `/private/tmp/t12-final-e2e.log`; recorded exit code: `/private/tmp/t12-final-e2e.exit`.

## Notes

An earlier browser-clock approach used a 2099 client clock while SSR and command deadlines used real server time. It created an expired proposal and hydration mismatch. The fixture now derives a future Monday–Monday Korean-time week, in-week old/new slots, end, and deadlines from the current date, with no year literals.

Viewport evidence is local only:

- `/private/tmp/t12-visual/reschedule-dialog-360.png`
- `/private/tmp/t12-visual/reschedule-dialog-actions-360.png`
- `/private/tmp/t12-visual/reschedule-dialog-error-360.png`
