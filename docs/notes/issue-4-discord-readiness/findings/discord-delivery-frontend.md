# T04 frontend implementation findings — 2026-11-05

## Implemented surface

- `/settings` shows the authenticated Discord profile and the current delivery state. It supports consent, withdrawal, test-DM retry, and user-facing failure messages without exposing a Discord subject, generation, challenge ID, or token.
- `/notifications/confirm?token=…` is read-only on GET. It renders an explicit confirmation button; only the authenticated member's POST server function consumes the challenge.
- The server-function wrapper dynamically imports the Node/DB delivery module via `createServerOnlyFn`. It uses the active member determined on the server, not a client-supplied member ID.
- Test-DM URLs derive only from validated `BETTER_AUTH_URL`, never the inbound request Host, so a spoofed Host cannot direct a token-bearing DM link elsewhere.
- `AppShell` exposes `내 설정` from the signed-in profile area and keeps the three primary navigation items unchanged.

## Validation

- `pnpm typecheck` — passed.
- `pnpm lint` — passed.
- `pnpm build` — passed; the browser output does not include the identity delivery module or Node crypto/PG imports.
- `pnpm exec playwright test tests/e2e/discord-delivery.spec.ts` — passed (3 tests): consent and missing-bot feedback, confirmation GET leaves `consumed_at` and `confirmed_at` unchanged, and replayed preference calls for anonymous/inactive sessions return the server-side active-member denial.

## Scope and remaining evidence

- No real Discord DM was sent and no real credentials were read. T04b still requires the approved account to receive the DM, open the link, test withdrawal/re-consent, and observe blocked-DM guidance.
- The full independent verifier gate remains the completion authority.
