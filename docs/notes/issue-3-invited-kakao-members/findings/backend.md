# T03 backend findings

## Implemented boundary

- OAuth initiation accepts no enrollment intent so an already active Kakao member can sign in again.
- A valid, incomplete intent is attached to Better Auth server OAuth context. Invalid, expired, revoked, and completed intent cookies are ignored for OAuth initiation.
- New accounts and pending accounts must activate through the invitation transaction. Active account bindings are checked against the persisted Kakao provider account before sign-in is allowed.
- `getViewer` obtains a signed Better Auth session from request headers with cookie cache and refresh disabled, then reads the current active member row.
- When Better Auth is not configured, `getViewer` returns `null`; unrelated authentication or database failures still propagate.
- Invitation failures caused by an invalid, expired, revoked, or consumed invitation redirect to the login error state. Unexpected failures propagate instead of being mislabeled as an invalid invitation.
- Enrollment cookies are marked `Secure` for HTTPS invitation requests and remain compatible with local HTTP development.
- Server functions import PostgreSQL-backed identity code dynamically so browser bundles do not evaluate `pg`.

## Verification status

- The real Better Auth handler matrix covers new-account success and rejection without an intent, callback-time revocation and expiration, pending-account recovery with a new intent, failed recovery without a session, inactive-member denial, persisted Kakao binding mismatch, and concurrent callback safety.
- `pnpm test` passed 21 tests in 4 files against the local PostgreSQL test database. `pnpm typecheck`, `pnpm lint`, and `pnpm build` passed.
- The production client output contains no `pg` or `node:crypto` reference after the `createServerOnlyFn` boundaries were added.
- The review regressions cover absent auth configuration, signed session viewer access, HTTPS and HTTP enrollment-cookie behavior, expected invitation-error redirects, and propagation of an unexpected database configuration failure.

## Remaining gap

- T03b real Kakao credential verification is intentionally outstanding. No personal provider credentials were read or created for local T03a verification.
