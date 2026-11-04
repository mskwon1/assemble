import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getAuth, resetAuthForTesting } from '../src/modules/identity/auth.js'
import { beginEnrollment, createInvitation, revokeInvitation } from '../src/modules/identity/service.js'
import { getViewerForRequest } from '../src/server/identity.functions.js'
import { completeKakaoOAuth, completeKakaoOAuthConcurrently, configureOAuthEnvironment, connectionString, execute, installOAuthFixture, query, sessionCookie, startKakaoOAuth } from './helpers/oauth-fixture.js'

configureOAuthEnvironment()

describe('Better Auth Kakao enrollment boundary', () => {
  installOAuthFixture()

  beforeAll(() => {
    process.env.DATABASE_URL = connectionString
  })
  afterAll(resetAuthForTesting)

  it('allows OAuth start without intent but rejects a new callback before member or session creation', async () => {
    const start = await startKakaoOAuth()
    const response = await completeKakaoOAuth(start, 'new-without-intent')

    expect(response.status).toBeGreaterThanOrEqual(300)
    await expectCounts({ accounts: 0, members: 0, sessions: 0 })
  })

  it('activates a valid invited account and permits its later login without consuming another invitation', async () => {
    const invitation = await createInvitation()
    const intent = await beginEnrollment(invitation.token)
    const activation = await completeKakaoOAuth(await startKakaoOAuth(intent.intentId), 'returning-kakao')
    const firstCookie = sessionCookie(activation)

    expect(await getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: firstCookie } }))).toMatchObject({ displayName: 'Kakao returning-kakao' })
    const spareInvitation = await createInvitation()
    const returning = await completeKakaoOAuth(await startKakaoOAuth(), 'returning-kakao')

    expect(returning.status).toBeGreaterThanOrEqual(300)
    expect(await getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: sessionCookie(returning) } }))).toMatchObject({ displayName: 'Kakao returning-kakao' })
    await expectCounts({ accounts: 1, members: 1, sessions: 2 })
    expect((await query<{ readonly consumed_at: Date | null }>('SELECT consumed_at FROM invitations WHERE id = $1', [spareInvitation.id]))[0]?.consumed_at).toBeNull()
  })

  it.each(['revoked', 'expired'] as const)('rejects callback when the intent is %s at callback time', async (condition) => {
    const invitation = await createInvitation()
    const intent = await beginEnrollment(invitation.token)
    const start = await startKakaoOAuth(intent.intentId)
    if (condition === 'revoked') await revokeInvitation(invitation.id)
    else await execute("UPDATE enrollment_intents SET expires_at = now() - interval '1 second' WHERE id = $1", [intent.intentId])

    const response = await completeKakaoOAuth(start, `callback-${condition}`)
    expect(response.status).toBeGreaterThanOrEqual(300)
    await expectCounts({ accounts: 0, members: 0, sessions: 0 })
  })

  it('leaves a pending auth account without a session on callback-time revocation, then recovers it through existing-account validation', async () => {
    const firstInvitation = await createInvitation()
    const firstIntent = await beginEnrollment(firstInvitation.token)
    await execute(`
      CREATE OR REPLACE FUNCTION oauth_test_revoke_invitation_after_account_insert() RETURNS trigger AS $$
      BEGIN
        IF NEW.provider_id = 'kakao' THEN
          UPDATE invitations SET revoked_at = now()
          WHERE id = (SELECT invitation_id FROM enrollment_intents WHERE id = '${firstIntent.intentId}');
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER oauth_test_revoke_invitation_after_account_insert
      AFTER INSERT ON account FOR EACH ROW EXECUTE FUNCTION oauth_test_revoke_invitation_after_account_insert();
    `)
    try {
      const failed = await completeKakaoOAuth(await startKakaoOAuth(firstIntent.intentId), 'recoverable-pending')
      expect(failed.status).toBeGreaterThanOrEqual(300)
      await expectCounts({ accounts: 1, members: 0, sessions: 0 })
    } finally {
      await execute('DROP TRIGGER IF EXISTS oauth_test_revoke_invitation_after_account_insert ON account; DROP FUNCTION IF EXISTS oauth_test_revoke_invitation_after_account_insert()')
    }

    const secondInvitation = await createInvitation()
    const secondIntent = await beginEnrollment(secondInvitation.token)
    const recovered = await completeKakaoOAuth(await startKakaoOAuth(secondIntent.intentId), 'recoverable-pending')
    expect(recovered.status).toBeGreaterThanOrEqual(300)
    expect(await getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: sessionCookie(recovered) } }))).toMatchObject({ displayName: 'Kakao recoverable-pending' })
    await expectCounts({ accounts: 1, members: 1, sessions: 1 })
  })

  it('denies pending identities without a live intent and denies inactive identities even with a new intent', async () => {
    await execute("INSERT INTO \"user\" (id, name, email) VALUES ('pending-user', 'pending', 'pending@kakao.placeholder.invalid')")
    await execute("INSERT INTO account (id, account_id, provider_id, user_id) VALUES ('pending-account', 'pending-subject', 'kakao', 'pending-user')")
    const pending = await completeKakaoOAuth(await startKakaoOAuth(), 'pending-subject')
    expect(pending.status).toBeGreaterThanOrEqual(300)
    expect((await query<{ readonly count: string }>('SELECT count(*) FROM session'))[0]?.count).toBe('0')

    await execute("INSERT INTO \"user\" (id, name, email) VALUES ('inactive-user', 'inactive', 'inactive@kakao.placeholder.invalid')")
    await execute("INSERT INTO account (id, account_id, provider_id, user_id) VALUES ('inactive-account', 'inactive-subject', 'kakao', 'inactive-user')")
    await execute("INSERT INTO members (auth_user_id, kakao_subject, display_name, status) VALUES ('inactive-user', 'inactive-subject', 'inactive', 'inactive')")
    const invitation = await createInvitation()
    const inactive = await completeKakaoOAuth(await startKakaoOAuth((await beginEnrollment(invitation.token)).intentId), 'inactive-subject')
    expect(inactive.status).toBeGreaterThanOrEqual(300)
    expect((await query<{ readonly count: string }>('SELECT count(*) FROM session'))[0]?.count).toBe('0')
    expect((await query<{ readonly consumed_at: Date | null }>('SELECT consumed_at FROM invitations WHERE id = $1', [invitation.id]))[0]?.consumed_at).toBeNull()
  })

  it('serializes callbacks so one invitation activates only one Kakao identity', async () => {
    const invitation = await createInvitation()
    const [firstIntent, secondIntent] = await Promise.all([beginEnrollment(invitation.token), beginEnrollment(invitation.token)])
    const responses = await completeKakaoOAuthConcurrently([
      { start: await startKakaoOAuth(firstIntent.intentId), kakaoSubject: 'race-one' },
      { start: await startKakaoOAuth(secondIntent.intentId), kakaoSubject: 'race-two' },
    ])

    expect(responses.filter((response) => response.status >= 300 && response.status < 400)).toHaveLength(2)
    await expectCounts({ accounts: 2, members: 1, sessions: 1 })
    expect((await query<{ readonly count: string }>('SELECT count(*) FROM invitations WHERE consumed_at IS NOT NULL'))[0]?.count).toBe('1')
  })

  it('keeps the Kakao provider-account mapping unique during concurrent same-identity callbacks', async () => {
    const firstInvitation = await createInvitation()
    const secondInvitation = await createInvitation()
    const [firstIntent, secondIntent] = await Promise.all([beginEnrollment(firstInvitation.token), beginEnrollment(secondInvitation.token)])
    const responses = await completeKakaoOAuthConcurrently([
      { start: await startKakaoOAuth(firstIntent.intentId), kakaoSubject: 'same-kakao' },
      { start: await startKakaoOAuth(secondIntent.intentId), kakaoSubject: 'same-kakao' },
    ])

    expect(responses.filter((response) => response.status >= 300 && response.status < 400)).toHaveLength(2)
    expect((await query<{ readonly count: string }>("SELECT count(*) FROM account WHERE provider_id = 'kakao' AND account_id = 'same-kakao'"))[0]?.count).toBe('1')
    expect((await query<{ readonly count: string }>("SELECT count(*) FROM members WHERE kakao_subject = 'same-kakao'"))[0]?.count).toBe('1')
    expect((await query<{ readonly count: string }>('SELECT count(*) FROM invitations WHERE consumed_at IS NOT NULL'))[0]?.count).toBe('1')
    expect(Number((await query<{ readonly count: string }>('SELECT count(*) FROM session'))[0]?.count)).toBeGreaterThanOrEqual(1)
  })

  it('does not expose disabled or non-Kakao Better Auth routes as an enrollment bypass', async () => {
    const paths = ['/link-social', '/unlink-account', '/get-access-token', '/refresh-token', '/account-info', '/sign-in/social']
    for (const path of paths) {
      const response = await getAuth().handler(new Request(`http://localhost:3000/api/auth${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(path === '/sign-in/social' ? { provider: 'discord' } : {}),
      }))
      expect(response.status).toBeGreaterThanOrEqual(400)
    }
    await expectCounts({ accounts: 0, members: 0, sessions: 0 })
  })
})

async function expectCounts(expected: { readonly accounts: number; readonly members: number; readonly sessions: number }): Promise<void> {
  const rows = await query<{ readonly accounts: string; readonly members: string; readonly sessions: string }>('SELECT (SELECT count(*) FROM account) AS accounts, (SELECT count(*) FROM members) AS members, (SELECT count(*) FROM session) AS sessions')
  expect(rows[0]).toMatchObject({ accounts: String(expected.accounts), members: String(expected.members), sessions: String(expected.sessions) })
}
