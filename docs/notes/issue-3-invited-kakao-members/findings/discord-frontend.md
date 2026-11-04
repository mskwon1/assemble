# Discord frontend implementation findings

- The login form now posts the real Better Auth social sign-in endpoint with `provider: 'discord'`; browser tests intercept only Discord's provider page to exercise cancellation and callback recovery.
- Protected routes retain their internal destination through a validated `returnTo` search value. The helper preserves valid percent-encoded path/query content while rejecting protocol-relative, encoded backslash, control-character, malformed, and non-local candidates.
- The auth route dynamically imports the Node-only authentication module through `createServerOnlyFn`, preserving the browser/server boundary.
- Browser database fixtures now require the planned `discord_subject` column and Discord provider account. Integrated Playwright must run after the backend migration and migration test slot finishes.
