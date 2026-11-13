# W01 FullCalendar drag repair v2 — 2026-11-13

## Change

The availability calendar now assigns its documented `headerToolbarClass` a
stable local name and applies the 44px target only there. Its configured
FullCalendar height is 528px (`520 + (44 - 36)`), preserving the time-grid
space that the 8px taller toolbar consumed inside the former fixed 520px
layout. The loading placeholder is the same 528px content height and its
outer calendar minimum is 546px, accounting for the existing 8px padding and
1px border on each side.

## Evidence

- FullCalendar v7 renders `headerToolbarClass` on the toolbar root, so the
  local selector cannot reach event drag/resize controls.
- The scoped-toolbar-only candidate at height 520 reproduced the original
  failure: 27 passed, 1 failed in the availability plus W01 acceptance run;
  the saved draft range was unchanged after the move.
- The supported `height={528}` candidate passed the original complete
  select/move/resize/persist assertion with retry zero:
  `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' PLAYWRIGHT_JSON_OUTPUT_NAME=/private/tmp/w01-height528-focused.json pnpm exec playwright test tests/e2e/availability-calendar.spec.ts --grep 'styled calendar' --retries=0 --reporter=line,json` → 1 passed.

The ResizeObserver warning observed in the Vite development run remains observable during the
run. It did not fail the test and is separate from the saved-range regression.

## Next verification

The complete availability and W01 acceptance suites passed28/28 without retries. Typecheck, lint, build, production verification and design sync passed. Whole server/browser regression gates remain before a fresh independent verifier. No custom
toolbar was introduced.
