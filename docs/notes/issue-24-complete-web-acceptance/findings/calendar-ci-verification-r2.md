# PR #45 CI repair verification R2 — 2026-11-13

## Verdict

- **PASS —** the PR #45 follow-up fixes the R1 lifecycle regression while preserving the intended SSR hydration boundary, common-window rendering, and responsive initial view. This verifies only the bounded availability-calendar CI repair; W01 as a whole remains incomplete.

## Claim and criteria

The repair must remove the availability page's server/client calendar-title mismatch without suppressing hydration errors, keep direct controls and state available during calendar initialization, make the common-window fixture time independent, and retain the initial mobile day / desktop week behavior after the deferred mount.

## Evidence

- `src/components/scheduling/availability-editor.tsx` — server and first client render share the accessible fixed-height status placeholder. The calendar then mounts after hydration. Both the responsive-view and focused-range effects depend on `calendarReady`, fixing the R1 ordering defect where the ref was absent on first effect execution.
- `src/routes/parties_.$eventId.availability.tsx` — the deadline minimum begins unset and is populated in the client effect, so the initial SSR/client markup does not serialize different current-minute values.
- `tests/e2e/availability-calendar.spec.ts` — a future 2099 fixture avoids the route's current-time common-window clamp, uses `bigint` for the future Unix epoch calculation, rejects availability hydration errors, and opens fresh 360/390/430px day views plus the 1280px week view without a resize event. These assertions would fail against the R1 implementation because it did not rerun the responsive effect after mount.
- `pnpm typecheck` — passed.
- `pnpm lint` — passed with zero warnings/errors.
- `python3 scripts/sync_design.py --check` — passed.
- `pnpm build` — passed.
- `pnpm verify:production` — passed; its temporary loopback servers shut down cleanly.
- `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test tests/e2e/availability-calendar.spec.ts --grep 'common submitted windows|initial .*availability calendar' --retries=0 --reporter=line` — independently passed: **5/5**. It covered hydration/common-window behavior and first-load 360/390/430 day plus 1280 week selection against the authorized isolated database.
- `lsof -nP -iTCP:3100 -sTCP:LISTEN` — no listener after the verification run.
- `git diff --check` — passed.

## Gaps

- The parent route currently initializes `focusedRange` as `undefined`; no production first-render focused-range path exists to exercise. The component effect now safely reruns if such a prop is supplied later, and existing mounted common-window navigation remains in the related suite.
- The broader 29-test author run is supporting evidence only; this independent runtime pass intentionally covers the repaired branches rather than replacing W01's remaining acceptance work.

## Risks

- Chromium still reported `ResizeObserver` notifications during some responsive FullCalendar tests. Assertions passed and the warning is separate from the React hydration mismatch repaired here.
- Confirmed-calendar tests have a distinct current-date FullCalendar hydration warning. This availability-editor repair does not change that component.
