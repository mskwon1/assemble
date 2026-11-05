# Calendar design alignment

- **Date:** 2026-11-05
- **Scope:** T10 `/calendar` visual alignment only.

The installed FullCalendar v7 classic theme uses generated internal class names, so the new T10 v6-style `.fc-*` selectors could not consistently control its toolbar or grid. The calendar route now owns the visible period heading and previous, today, and next compact `Button` controls; `datesSet` updates the heading from `ViewApi.title` while the calendar API preserves the current date and selected view.

The scoped `.confirmed-calendar` CSS maps the v7 `--fc-classic-*` palette variables to the project surface, border, foreground, primary, selection-event, and today tokens. The toolbar wraps at narrow widths and retains 44px compact controls. Event content remains 14px with its secondary participant count at 12px.

Static validation is recorded by the implementation handoff; runtime, database, browser, and build validation remain with the main executor.
