# W01 availability drag regression diagnosis v2 — 2026-11-13

## Result

The reproducible draft-move failure is caused by the new broad 44px FullCalendar
button rule, not by the availability command or the persisted-range assertion.
The exact FullCalendar internal hit-calculation mechanism is not established.
Three distinct repair hypotheses were tested without success, so this record
stops before changing product code.

## Reproduction

The unchanged baseline at `dd1e8d5` passed the original
`availability-calendar.spec.ts` suite with **7/7**, retry zero. The resumed W01
worktree with the same editor and test, but with
`.availability-calendar button { min-width/min-height: var(--size-touch-min) }`
at `src/styles.css:237`, reproduces the failed move and leaves the saved draft
at `2099-11-02T07:00:00.000Z`–`2099-11-02T08:30:00.000Z`.

The interaction command itself accepts an updated range when it receives one:
`AvailabilityEditor.calendarChange` replaces the React range at
`src/components/scheduling/availability-editor.tsx:72-76`, and the test's
first drag/save creates and persists a range. The failed step is the second
FullCalendar `eventDrop` gesture at
`tests/e2e/availability-calendar.spec.ts:125-138`; no changed range reaches
the save request.

## Controlled comparison

One temporary Playwright fixture used the same seeded event and gesture in the
same browser run. With the current rule, the personal event moved only from
`y=368` to `y=376` and the database stayed unchanged. Injecting only a
temporary override that restores the pre-W01 button dimensions moved it from
`y=368` to `y=293` and persisted `05:30Z`–`07:00Z`.

The only relevant source difference from the passing baseline is the 44px
rule: `availability-editor.tsx` and `availability-calendar.spec.ts` have no
diff. FullCalendar is configured with fixed `height={520}` at
`availability-editor.tsx:81`; enlarging the five toolbar buttons changes its
toolbar geometry while preserving that fixed calendar configuration.

## Rejected hypotheses

1. Replacing the test's fixed `-72` move with the measured Korean `오후 3시`
   label coordinate still failed under the current rule. The problem is not
   merely that the test's destination used a stale fixed pixel distance.
2. Temporarily increasing the rendered `.fc` CSS height to `528px` did not
   restore the event drop. It does not prove that a real FullCalendar prop
   change would fail, but a CSS-only height override is not a repair.
3. Dispatching a browser `resize` event after mount did not restore the event
   drop, so a normal resize recalculation is insufficient.

## Recommended next repair unit

Do not weaken the persisted-range assertion or remove the 44px requirement.
Treat the FullCalendar toolbar accessibility contract as a separate component
decision: use a supported/custom toolbar or another interaction-safe hit-area
approach that leaves the library's fixed-height time-grid geometry intact.
Before implementation, test the candidate against the exact drag/save flow in
`availability-calendar.spec.ts:90-138` and the four-width toolbar-size test.
If retaining FullCalendar's built-in toolbar is required, prototype a real
component-level size configuration (not a post-mount CSS override) and prove
the drag callback receives an updated range before changing the product.

## Execution evidence

- Baseline durable report: `/private/tmp/w01-diagnosis-baseline.json`, 7
  expected, 0 unexpected.
- Current/legacy comparison: `/private/tmp/w01-diagnosis-target.log`.
- Measured destination and CSS-height experiment:
  `/private/tmp/w01-diagnosis-destination.log` and
  `/private/tmp/w01-diagnosis-balanced.log`.
- Resize experiment: `/private/tmp/w01-diagnosis-resize.log`.

All database runs used only `[::1]:55433/game_schedule_test` in the approved
`game-schedule-t13-isolated-test` container. No provider endpoint or actual
development database was contacted.
