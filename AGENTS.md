# Project working agreements

This is a personal project, independent of the user's employer. The repository host is github.com. Do not use corporate GitHub, Dooray tasks, company identities, or company credentials for this project.

## Read before work

- `README.md` for the project map and `docs/HANDOFF.md` for session handoff, open decisions, and machine setup.
- `docs/notes/INDEX.md` and the current task's README for state and handoff.
- `docs/requirements.md`, `docs/architecture.md`, and `DESIGN.md` for current product, technical, and visual contracts.
- `CONTRIBUTING.md` for the repository's artifact workflow.

## Record work in this repository

- The user explicitly overrides dev-notes' external-only storage rule: use `docs/notes/issue-<number>-<task>/` for new GitHub issue work (PRD, ADR, TDD, TASKS, and README). Preserve existing dated planning records. Keep records alongside code.
- The main agent writes artifacts. A separate `verifier` reviews evidence, template structure, and PRD ↔ TDD ↔ TASKS coverage before application implementation. For a failed review, use a fresh verifier after corrections, at most two rounds.
- For architecture changes, a separate subagent must trace the design against the current code and realistic failure and recovery scenarios before implementation. Resolve blocking findings and obtain review of the revised design before coding.
- Task README metadata is the only task status source. Mirror its summary/date/status in `docs/notes/INDEX.md`; update TASKS progress in the same change.
- Accepted ADR bodies are immutable. Add a new ADR for a changed decision; only the old ADR's status may change. Numbers are unique within each task directory; cross-task references include the path.
- Record confirmed requirements, proposed technical choices, observed evidence, and untested assumptions separately. Never mark app functionality done based on static mockups.
- For scope or architectural changes, update the relevant artifact before implementation. Keep routine fixes proportional: update an existing task instead of creating a full new document set for every typo.

## Verify and hand off

- Run `python3 scripts/sync_design.py --check` for design changes. Generated files must match `DESIGN.md`.
- Reuse the UI contracts in `docs/design/components.md`; preserve provenance in `.stitch/metadata.json` when changing mockups.
- Keep database/auth and Node-only modules behind TanStack Start's server boundary (`.server.*`, the server-only marker, or `createServerOnlyFn`). Browser-imported server-function wrappers and routes must not pull `pg` or Node built-ins into client output. Verify real client navigation as well as SSR after boundary changes.
- Inspect the staged diff and run relevant checks before committing. Keep secrets, environment files, local runtime state, and corporate identity out of commits.
- Report concrete files, checks, remaining uncertainties, and the next task. Preserve unrelated user changes; never force push or overwrite history without explicit authorization.
