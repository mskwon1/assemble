# PR #45 CI repair verification R1 — 2026-11-13

## Verdict

- **FAIL —** the SSR hydration and time-dependent fixture repair has sound static evidence, but the client-only FullCalendar mount breaks the editor's existing first-render responsive view and focused-range behavior.

## Claim and criteria

The repair must make the availability page deterministic across SSR and hydration, preserve all calendar/editor behavior (including mobile day view and focused navigation), keep direct-entry controls available, and make the previous CI fixture independent of wall-clock time.

## Evidence

- `src/components/scheduling/availability-editor.tsx` renders the same `role="status"` placeholder on the server and the first browser render, then mounts FullCalendar after `useEffect`; this addresses the observed Korean range-title hydration mismatch without suppressing hydration errors.
- `src/routes/parties_.$eventId.availability.tsx` leaves the deadline `min` unset until the client effect, so the first server/client markup is deterministic. Server-side validation remains outside this UI attribute.
- `tests/e2e/availability-calendar.spec.ts` uses a 2099 availability period and `bigint` for epoch modulo, eliminating the 2026 fixture's past-date/32-bit overflow dependence. Its hydration listener is installed before navigation and asserts no matching React hydration error after the calendar reports ready.
- Fresh verifier checks passed: `pnpm typecheck`, `pnpm lint`, `python3 scripts/sync_design.py --check`, and `git diff --check`.

## Blocking defect

- `availability-editor.tsx:48-60` runs the responsive-view effect only once. During that effect `calendarReady` is still false and `calendar.current` is null, but `responsiveView.current` is set to `timeGridDay` for a mobile viewport. When FullCalendar mounts after the later state update, the effect does not run again because it has an empty dependency array. The new calendar therefore keeps its `initialView="timeGridWeek"` on an initial 360/390/430px load until a resize event occurs. This violates the documented mobile day-view behavior and can restore horizontal overflow on a fresh mobile page.
- The same deferred mount prevents the `focusedRange` effect from applying on first mount when the prop is already present: its effect can run before `calendar.current` exists and does not depend on `calendarReady`. A focused availability link can consequently open the initial week/date rather than its requested range.

## Required repair and evidence

1. Re-run responsive view and focused-range synchronization after FullCalendar mounts (for example by making the effects depend on `calendarReady`, while preserving their resize/prop behavior).
2. Add a browser regression that opens a 360px page without resizing and proves the initial day view is selected; add a focused-range case if the route uses that prop. Retain the hydration assertion.
3. Re-run the affected availability/calendar/reschedule suite with retries disabled after the database lease is available. The author-reported 19/19 run predates this verification finding and does not prove the missing initial mobile behavior.

## Gaps

- The shared database and port 3100 are currently leased to D01, so this verification did not run browser tests. The static defect is independently sufficient for a FAIL verdict.
- This verdict covers the PR #45 availability repair only, not W01's overall acceptance criteria.

## Risks

- The placeholder's outer 520px height plus padding differs slightly from the mounted calendar's content-box geometry. It is not yet shown to cause layout shift and is secondary to the confirmed responsive/focus regression.
