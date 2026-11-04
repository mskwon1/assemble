# Discord backend findings

## Observed behavior

- Better Auth's Discord provider requests the OAuth token endpoint at
  `https://discord.com/api/oauth2/token` and user information at
  `https://discord.com/api/users/@me`.
- The provider derives Discord's default avatar from the account ID when the
  profile has no avatar. That account ID must be a numeric Discord snowflake;
  mocked OAuth profiles therefore use numeric IDs too.
- With `disableDefaultScope: true` and `scope: ['identify']`, the configured
  OAuth start URL requests only `identify`. The user record receives a local
  placeholder email and `email_verified = false`.

## Cutover decision

- Migration `0002_discord_identity_cutover` aborts before changing the member
  column when any legacy member row exists. It does not infer Discord ownership
  from a Kakao subject, delete legacy rows, or merge accounts.
- An empty legacy member table is renamed to the Discord subject column and its
  uniqueness index is renamed. Existing non-member Better Auth records remain
  intact and cannot become active without a newly validated Discord binding and
  enrollment intent.

## Verification evidence

- `tests/migrate.integration.test.ts`: empty migration, populated legacy-table
  refusal, and repeat migration behavior passed against the dedicated test DB.
- `tests/identity.service.test.ts`: seven invitation, intent, binding, and
  session boundary tests passed.
- `tests/identity.oauth.test.ts`: nine mocked provider callback tests passed,
  including identify-only profile creation, pending recovery, callback races,
  and disabled/non-Discord route rejection.

## Remaining boundary

- No real Discord provider call was made. Real credentials are intentionally
  outside this test slice and must only be exercised by the integration owner.
