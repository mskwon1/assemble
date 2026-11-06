## T13 source review — 2026-11-06

**Reviewer:** independent code-reviewer

### Scope

- Host-transfer persistence and migration, command/read modules, leave/cancel integration, notification handlers, server-function boundary, generated route, detail/home/response UI, browser test database configuration, and all added T13 tests.
- This is a read-only source review. It does not replace the pending PostgreSQL matrix, browser run, or later independent implementation-verifier gate.

### Spec and root-cause review

- No CRITICAL, HIGH, MEDIUM, or LOW actionable source finding was identified.
- The implementation preserves the event-lock then active-member/exact-receipt order. It validates the current target participation and active target at request time; response requires the stored target's still-current participation; acceptance only updates `events.host_member_id`.
- Target leave and event cancellation terminate pending transfers and fence recoverable request jobs. A later accepted transfer fences older host-change jobs. The notification resolvers independently recheck current transfer/event/participation state before sending.
- The web flow keeps a request command ID for a same-input retry, creates a new ID after target selection changes, and does not replace a stale request ID with a newer one. Server-only loading keeps `pg` behind `createServerOnlyFn`.
- The temporary E2E DB URL helper validates any environment override through the existing loopback/test-database parser; it does not weaken that guard or change product behavior.

### Diagnostics run by reviewer

- `git diff --check` — passed.
- `pnpm typecheck` — passed.
- `pnpm lint` — passed with 0 warnings/errors.

### Residual validation required

- Runtime correctness remains contingent on the separately owned full PostgreSQL race/notification matrix and browser flow. The source review does not claim those tests passed.

### Follow-up review — visual and fixture changes

- Root's visual review found raw `open`/`uncoordinated` enum values in the transfer response page. The follow-up correctly uses the shared recruitment and schedule label mappings at `src/routes/parties_.$eventId.transfers.$transferId.tsx:4,92`; the requester's label is also explicit and the compact heading remains readable at 360px.
- The added browser coverage asserts the localized labels, keyboard acceptance, request/retry command identity, cancellation guidance, stale/forbidden states, and optional evidence captures. It also uses a future Korean-week fixture rather than a browser-only far-future clock.
- The shared E2E test-database helper continues to validate the environment override through `parseDatabaseUrl`; the migration journal entry is consecutive and matches `0009_host_transfers`.
- Re-ran `git diff --check`, `pnpm typecheck`, and `pnpm lint`; all passed. No new actionable source issue was identified. Browser execution remains deliberately outside this review and is still required.

### Recommendation

**COMMENT** — no source correction requested at this review point; continue the planned runtime and independent acceptance verification.
