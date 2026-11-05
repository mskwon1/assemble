# Backend implementation findings

- The merged T10 reminder helper already accepts a single participation ID, so final-time acceptance can enqueue only the new participant's future reminders without changing notification handlers.
- The existing proposal rejection path deliberately starts a new availability round immediately. It remains unchanged; host-controlled recruitment reopening uses a separate command and retains the closed source round only as draft data for the next manual close.
- Event detail now exposes a minimal current final schedule for invited members. Proposal-response detail remains limited to current participants.
- `tests/recruitment-reopen.integration.test.ts` has 10 focused real-PostgreSQL cases: pre-final draft preservation and closed-round rejection; final refill, final-only manual close, and confirmation/reminder boundaries; unauthorised/full/cancelled/ended/stale guards; rejoin isolation; notification transaction rollback; availability/proposal recoverable-state cancellation and terminal-history preservation; and old proposal rejection. The final focused run passed 10/10 on 2026-11-05. The separate race suite owns forced multi-client interleavings.
