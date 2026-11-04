# Frontend findings — T03a

## Observed implementation boundary

- 2026-11-04: T02 supplied the product shell and shared UI primitives. The initial T03 implementation left static public placeholder routes for login and invitation administration; T03a replaces them with server-function-backed UI. Client state only presents responses and never supplies a user or role.
- `/`, `/calendar`, `/me/parties`, and `/focus-demo` require `getViewer` in both SSR and client navigation. `/admin/invitations` additionally requires the `admin` role before listing or changing invitations.
- `/ui` remains intentionally public because it is a data-free component accessibility gallery. It neither reads viewer/invitation data nor exposes a product command. This preserves its narrow T02 review purpose.

## UI security decisions

- The Kakao login button submits the documented JSON POST to the actual Better Auth handler and only follows the URL returned by that handler. It has no local success or test-login branch.
- An invitation URL is retained in client state only for the newly issued invitation and is absent from the listing. A manual-copy fallback is visible if Clipboard access fails.
- Logout uses the actual Better Auth sign-out POST. Kakao display names and image fallback reuse the T02 Avatar primitive.

## Completed verification

- 2026-11-04: `CI=true pnpm test:e2e` passed 13/13 using a fresh `127.0.0.1:3100` server, one worker, the dedicated local PostgreSQL test database, seeded active-member rows, and Better Auth HMAC session cookies. Coverage includes anonymous/ordinary-member guards, SSR and client navigation, avatar fallback, admin issue/revoke, and the actual Kakao login-start POST/failure UI.
- 2026-11-04: after the direct-transport regression addition, `CI=true pnpm test:e2e` passed 14/14. It captures the real `issueInvitation` server-function request made by an administrator and replays its URL, body, and transport headers against anonymous, ordinary-member, pending, inactive, and revoked-session browser contexts. Each receives the serialized active-administrator denial and leaves the invitation table empty. Pending, inactive, and revoked signed sessions also SSR-redirect from protected `/` to `/login`.
- 2026-11-04: the login cancellation test now uses the actual Better Auth start and callback handlers. Only the external Kakao authorization page is intercepted; it returns `access_denied` with the handler-issued state. The router validates duplicate error search values during SSR and normalizes the callback to `/login?error=oauth`, rendering the cancellation guidance with no page or console hydration errors.
- 2026-11-04: after rebuilding the final backend no-configuration path, `pnpm verify:production` passed. Its two clean production child processes explicitly blanked `BETTER_AUTH_SECRET`, Kakao provider variables, and database URLs; each returned a manual protected-page redirect from `/` to `/login`, rendered the exact unavailable-Kakao configuration guidance at `/login`, and retained the existing status/time, stylesheet, direct-route, and restart checks.
- The independent final gate must rerun the full suite against the final source state.
