import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getAuth, resetAuthForTesting } from '../src/modules/identity/auth.js'
import { beginEnrollment, selectWorkspaceForUser } from '../src/modules/identity/service.js'
import { getViewerForRequest } from '../src/server/identity.functions.js'
import { enrollmentCookieName, enrollmentFlow } from '../src/modules/identity/enrollment-flow.server.js'
import { discordMembershipRequiredCode, enrollmentFlowHeader } from '../src/lib/enrollment.js'
import { completeDiscordOAuth, completeDiscordOAuthConcurrently, configureOAuthEnvironment, connectionString, execute, installOAuthFixture, query, seedEnrollmentInvitation, sessionCookie, startDiscordOAuth } from './helpers/oauth-fixture.js'

configureOAuthEnvironment()

function callbackLocation(response: Response) {
  expect(response.status).toBe(302)
  return new URL(response.headers.get('location')!, 'http://localhost:3000')
}

describe('Better Auth Discord enrollment boundary', () => {
  installOAuthFixture()

  beforeAll(() => {
    process.env.DATABASE_URL = connectionString
  })
  afterAll(resetAuthForTesting)

  it.each([
    { issuers: [], status: 302 },
    { issuers: ['https://example.invalid'], status: 302 },
    { issuers: ['https://discord.com', 'https://discord.com'], status: 400 },
  ])('rejects a code unless it has a single Discord issuer (%#)', async ({ issuers, status }) => {
    const started = await startDiscordOAuth()
    const params = new URLSearchParams({ code: 'fixture-code', state: started.state })
    for (const issuer of issuers) params.append('iss', issuer)
    const exchange = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected exchange'))
    try {
      const response = await getAuth().handler(new Request('http://localhost:3000/api/auth/callback/discord?' + params, {
        headers: { cookie: started.cookies },
      }))
      expect(response.status).toBe(status)
      if (status === 302) expect(response.headers.get('location')).toBe('/login?error=invalid_issuer')
      expect(response.headers.getSetCookie().some(cookie => cookie.includes('session_token='))).toBe(false)
      expect(exchange).not.toHaveBeenCalled()
      await expectCounts({ accounts: 0, members: 0, sessions: 0 })
    } finally {
      exchange.mockRestore()
    }
  })

  it('accepts only GET on the Discord return endpoint', async () => {
    const response = await getAuth().handler(new Request('http://localhost:3000/api/auth/callback/discord', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://localhost:3000' },
      body: new URLSearchParams({ code: 'fixture-code', iss: 'https://discord.com' }),
    }))
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET')
    expect(response.headers.has('location')).toBe(false)
  })

  it('admits multiple guild members through one shared link and counts each new member once', async () => {
    const invite = await seedEnrollmentInvitation(1)
    await execute('UPDATE invitations SET server_shared=true WHERE id=$1', [invite.id])
    const start = async () => startDiscordOAuth((await beginEnrollment(invite.token)).intentId)
    const first = '100000000000000033'
    const second = '100000000000000034'
    const responses = await completeDiscordOAuthConcurrently([
      { start: await start(), discordSubject: first }, { start: await start(), discordSubject: second },
    ])
    for (const response of responses) expect(sessionCookie(response)).toContain('session_token=')
    expect(await query('SELECT workspace_id,role FROM members ORDER BY discord_subject')).toEqual([
      { workspace_id: 1, role: 'member' }, { workspace_id: 1, role: 'member' },
    ])
    expect(await query('SELECT 1 FROM discord_delivery_preferences WHERE consent_at IS NOT NULL')).toEqual([])
    await execute("UPDATE members SET role='admin' WHERE discord_subject=$1", [first])
    expect(sessionCookie(await completeDiscordOAuth(await start(), first))).toContain('session_token=')
    expect(await query('SELECT role FROM members WHERE discord_subject=$1', [first])).toEqual([{role:'admin'}])
    const outsider = await completeDiscordOAuth(await start(), '100000000000000035', 404, 10007)
    expect(sessionCookie(outsider)).not.toContain('session_token=')
    await execute("UPDATE members SET status='inactive' WHERE discord_subject=$1", [second])
    expect(sessionCookie(await completeDiscordOAuth(await start(), second))).not.toContain('session_token=')
    expect(await query('SELECT joined_count,consumed_at FROM invitations WHERE id=$1', [invite.id])).toEqual([{joined_count:2,consumed_at:null}])
    const pending = await start()
    await execute('UPDATE invitations SET revoked_at=now() WHERE id=$1', [invite.id])
    expect(sessionCookie(await completeDiscordOAuth(pending, '100000000000000036'))).not.toContain('session_token=')
    await expect(beginEnrollment(invite.token)).rejects.toThrow()
  })

  it('rejects a shared invite expiring between OAuth start and callback', async () => {
    const invite = await seedEnrollmentInvitation(1)
    await execute('UPDATE invitations SET server_shared=true WHERE id=$1', [invite.id])
    const intent = await beginEnrollment(invite.token)
    expect(intent.sharedWorkspaceId).toBe(1)
    const pending = await startDiscordOAuth(intent.intentId)
    await execute("UPDATE invitations SET expires_at=now()-interval '1 second' WHERE id=$1", [invite.id])
    expect(sessionCookie(await completeDiscordOAuth(pending, '100000000000000037'))).not.toContain('session_token=')
    await expect(beginEnrollment(invite.token)).rejects.toThrow()
    await expectCounts({ accounts: 0, members: 0, sessions: 0 })
  })

  it('allows a self-join only for the invoking Discord account and consumes it as a regular membership', async () => {
    const target = '100000000000000031'
    const invite = await seedEnrollmentInvitation(1)
    await execute('UPDATE invitations SET self_join_subject=$2 WHERE id=$1',[invite.id,target])
    const wrong = await beginEnrollment(invite.token)
    const mismatch = await completeDiscordOAuth(await startDiscordOAuth(wrong.intentId), '100000000000000032')
    expect(callbackLocation(mismatch).searchParams.getAll('error')).toContain('auth_invite_account_mismatch')
    await expectCounts({ accounts: 0, members: 0, sessions: 0 })
    const valid = await beginEnrollment(invite.token)
    const response = await completeDiscordOAuth(await startDiscordOAuth(valid.intentId),target)
    expect(sessionCookie(response)).toBeTruthy()
    expect(await query('SELECT workspace_id,discord_subject,role FROM members')).toEqual([{workspace_id:1,discord_subject:target,role:'member'}])
    await expect(beginEnrollment(invite.token)).rejects.toThrow()
  })

  it('keeps two invitation tabs and their concurrent OAuth states independent in one browser cookie jar', async () => {
    const workspaceB = (await query<{ id:number }>("INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES('600000000000000190','600000000000000191','B') RETURNING id"))[0]!.id
    try {
      const inviteA = await seedEnrollmentInvitation(1)
      const inviteB = await seedEnrollmentInvitation(workspaceB)
      const intentA = (await beginEnrollment(inviteA.token)).intentId
      const intentB = (await beginEnrollment(inviteB.token)).intentId
      const cookieFor = (id:string) => enrollmentCookieName(enrollmentFlow(id)) + '=' + id
      const invitations = [cookieFor(intentA),cookieFor(intentB)].join('; ')
      const ordinary = await startDiscordOAuth(undefined, invitations)
      await completeDiscordOAuth(ordinary,'100000000000000190')
      await expectCounts({ accounts:0, members:0, sessions:0 })

      const a = await startDiscordOAuth(intentA, invitations)
      const b = await startDiscordOAuth(intentB, invitations)
      expect(a.challenge).not.toBe(b.challenge)
      for (const wrongCookie of [b.cookies, a.cookies.replace(/=.*/, '=invalid-signature')]) {
        const denied = await completeDiscordOAuth({ ...a, cookies:wrongCookie }, '100000000000000191')
        expect(denied.headers.get('location')).toContain('state_mismatch')
      }
      await expectCounts({ accounts:0, members:0, sessions:0 })
      const cookies = [invitations,a.cookies,b.cookies].join('; ')
      const callbackA = await completeDiscordOAuth({ ...a,cookies },'100000000000000191')
      expect(sessionCookie(callbackA)).toContain('assemble_workspace=1')
      expect((await query('SELECT workspace_id FROM members')).map(row => row.workspace_id)).toEqual([1])
      expect((await query('SELECT consumed_at FROM invitations WHERE id=$1',[inviteB.id]))[0]?.consumed_at).toBeNull()
      const callbackB = await completeDiscordOAuth({ ...b,cookies },'100000000000000191')
      expect(sessionCookie(callbackB)).toContain('assemble_workspace=' + workspaceB)
      expect((await query('SELECT workspace_id FROM members ORDER BY workspace_id')).map(row => row.workspace_id)).toEqual([1,workspaceB])
      await expectCounts({ accounts:1, members:2, sessions:2 })
    } finally {
      await execute('DELETE FROM enrollment_intents WHERE invitation_id IN (SELECT id FROM invitations WHERE workspace_id=$1)', [workspaceB])
      await execute('DELETE FROM invitations WHERE workspace_id=$1', [workspaceB])
      await execute('DELETE FROM members WHERE workspace_id=$1', [workspaceB])
      await execute('DELETE FROM guild_workspaces WHERE id=$1', [workspaceB])
    }
  })

  it('rejects a missing, swapped, malformed or expired invitation binding before starting OAuth', async () => {
    const invite = await seedEnrollmentInvitation(1)
    const a = (await beginEnrollment(invite.token)).intentId
    const b = (await beginEnrollment(invite.token)).intentId
    const flow = enrollmentFlow(a)
    const name = enrollmentCookieName(flow)
    const start = (selected:string, cookie:string) => getAuth().handler(new Request('http://localhost:3000/api/auth/sign-in/social', {
      method:'POST',headers:{'content-type':'application/json',[enrollmentFlowHeader]:selected,cookie},
      body:JSON.stringify({ provider:'discord',callbackURL:'/' }),
    }))
    for (const [selected,cookie] of [[flow,''],[flow,name+'='+b],['invalid',name+'='+a]]) {
      expect((await start(selected!,cookie!)).status).toBe(400)
    }
    await execute("UPDATE enrollment_intents SET expires_at=now()-interval '1 second' WHERE id=$1",[a])
    expect((await start(flow,name+'='+a)).status).toBe(400)
    expect((await query('SELECT consumed_at FROM invitations WHERE id=$1',[invite.id]))[0]?.consumed_at).toBeNull()
    await expectCounts({accounts:0,members:0,sessions:0})
  })

  it('allows OAuth start without intent but rejects a new callback before member or session creation', async () => {
    const party = '/parties/68334cd0-948c-4919-909a-62aa4a12c390'
    const start = await startDiscordOAuth(undefined, undefined, party)
    const response = await completeDiscordOAuth(start, '100000000000000001')

    const location = callbackLocation(response)
    expect(location.pathname).toBe('/login')
    expect(location.searchParams.get('returnTo')).toBe(party)
    expect(location.searchParams.getAll('error')).toContain('auth_signup_required')
    expect(location.href).not.toContain('100000000000000001')
    await expectCounts({ accounts: 0, members: 0, sessions: 0 })
  })

  it('returns an unrecognized or replayed OAuth callback to the app login instead of the Better Auth error page', async () => {
    const stale = await getAuth().handler(new Request('http://localhost:3000/api/auth/callback/discord?error=access_denied&state=never-issued-state'))

    expect(stale.status).toBeGreaterThanOrEqual(300)
    expect(stale.status).toBeLessThan(400)
    expect(stale.headers.get('location')).toBe('/login?error=state_mismatch')

    const invitation = await seedEnrollmentInvitation(1)
    const intent = await beginEnrollment(invitation.token)
    const started = await startDiscordOAuth(intent.intentId)
    const cancelled = await getAuth().handler(new Request(`http://localhost:3000/api/auth/callback/discord?error=access_denied&state=${encodeURIComponent(started.state)}`, {
      headers: { cookie: started.cookies },
    }))
    expect(cancelled.headers.get('location')).toBe('/login?error=access_denied')

    const replayed = await getAuth().handler(new Request(`http://localhost:3000/api/auth/callback/discord?error=access_denied&state=${encodeURIComponent(started.state)}`, {
      headers: { cookie: started.cookies },
    }))
    expect(replayed.status).toBeGreaterThanOrEqual(300)
    expect(replayed.status).toBeLessThan(400)
    expect(replayed.headers.get('location')).toBe('/login?error=state_mismatch')
  })

  it('issues a 30-day cookie, renews after a day of activity and never revives an expired session', async () => {
    const invitation = await seedEnrollmentInvitation(1)
    const intent = await beginEnrollment(invitation.token)
    const login = await completeDiscordOAuth(await startDiscordOAuth(intent.intentId), '100000000000000210')
    const cookie = login.headers.getSetCookie().find(value => value.startsWith('better-auth.session_token='))
    expect(cookie).toMatch(/Max-Age=2592000\b/i)
    expect(cookie).toMatch(/HttpOnly/i)
    const request = new Request('http://localhost:3000/', { headers: { cookie: sessionCookie(login) } })
    const expiry = async () => (await query<{ expires_at: Date }>('SELECT expires_at FROM session'))[0]!.expires_at.getTime()
    const day = 86_400_000
    expect(Math.abs(await expiry() - Date.now() - 30 * day)).toBeLessThan(10_000)
    await execute("UPDATE session SET expires_at=now()+interval '29 days 1 hour'")
    const recent = await expiry()
    expect(await getViewerForRequest(request)).toBeTruthy()
    expect(await expiry()).toBe(recent)
    await execute("UPDATE session SET expires_at=now()+interval '28 days 23 hours'")
    expect(await getViewerForRequest(request)).toBeTruthy()
    expect(Math.abs(await expiry() - Date.now() - 30 * day)).toBeLessThan(10_000)
    await execute("UPDATE session SET expires_at=now()-interval '1 second'")
    expect(await getViewerForRequest(request)).toBeNull()
    expect(await query('SELECT 1 FROM session')).toHaveLength(0)
  })

  it('activates a valid invited account and permits its later login without consuming another invitation', async () => {
    const invitation = await seedEnrollmentInvitation(1)
    const intent = await beginEnrollment(invitation.token)
    const activation = await completeDiscordOAuth(await startDiscordOAuth(intent.intentId), '100000000000000002')
    const firstCookie = sessionCookie(activation)

    expect(await getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: firstCookie } }))).toMatchObject({ displayName: 'Guild 100000000000000002' })
    expect((await query<{ readonly email: string; readonly email_verified: boolean }>('SELECT email, email_verified FROM "user"'))[0]).toEqual({
      email: '100000000000000002@discord.placeholder.invalid',
      email_verified: false,
    })
    const spareInvitation = await seedEnrollmentInvitation(1)
    const returning = await completeDiscordOAuth(await startDiscordOAuth(), '100000000000000002')

    expect(returning.status).toBeGreaterThanOrEqual(300)
    expect(await getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: sessionCookie(returning) } }))).toMatchObject({ displayName: 'Guild 100000000000000002' })
    await expectCounts({ accounts: 1, members: 1, sessions: 2 })
    expect((await query<{ readonly consumed_at: Date | null }>('SELECT consumed_at FROM invitations WHERE id = $1', [spareInvitation.id]))[0]?.consumed_at).toBeNull()
  })

  it('joins a second guild without copying admin authority; binds writes to the displayed membership', async () => {
    const subject = '100000000000000119'
    const guildB = await query<{ id: number }>("INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES ('600000000000000125','600000000000000126','시험 B') RETURNING id")
    const workspaceB = guildB[0]!.id
    try {
      const join = async (workspaceId: number) => {
        const invite = await seedEnrollmentInvitation(workspaceId)
        return completeDiscordOAuth(await startDiscordOAuth((await beginEnrollment(invite.token)).intentId), subject)
      }
      await join(1)
      await execute("UPDATE members SET role='admin' WHERE workspace_id=1 AND discord_subject=$1", [subject])
      const b = await join(workspaceB)
      const cookie = sessionCookie(b)
      expect(cookie).toContain('assemble_workspace=' + workspaceB)
      const viewer = (method: string, scope?: string) => getViewerForRequest(new Request('http://localhost:3000/', {
        method, headers: { cookie, ...(scope ? { 'x-assemble-workspace': scope } : {}) },
      }))
      await expect(viewer('GET')).resolves.toMatchObject({ workspaceId: workspaceB, role: 'member' })
      await expect(viewer('POST', '1')).resolves.toMatchObject({ workspaceId: 1, role: 'admin' })
      await expect(viewer('POST')).resolves.toBeNull()
      await expect(viewer('GET', '99999999')).resolves.toBeNull()
      const relogin = await completeDiscordOAuth(await startDiscordOAuth(), subject)
      const freshCookie = sessionCookie(relogin)
      expect(freshCookie).toContain('session_token=')
      expect(freshCookie).not.toContain('assemble_workspace=')
      const home = (cookie: string) => getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie } }))
      await expect(home(freshCookie)).resolves.toMatchObject({ workspaceId: workspaceB })
      await expect(home(freshCookie + '; assemble_workspace=1')).resolves.toMatchObject({ workspaceId: workspaceB })
      const { auth_user_id: userId } = (await query<{auth_user_id: string}>('SELECT auth_user_id FROM members WHERE discord_subject=$1 LIMIT 1', [subject]))[0]!
      await expect(selectWorkspaceForUser(userId, 99999999)).rejects.toThrow()
      const invite = await seedEnrollmentInvitation(1)
      const failedIntent = await beginEnrollment(invite.token)
      await completeDiscordOAuth(await startDiscordOAuth(failedIntent.intentId), subject, 404, 10007)
      expect((await query('SELECT completed_at FROM enrollment_intents WHERE id=$1', [failedIntent.intentId]))[0]?.completed_at).toBeNull()
      await expect(home(freshCookie)).resolves.toMatchObject({ workspaceId: workspaceB })
      await execute("UPDATE members SET status='inactive' WHERE workspace_id=$1 AND auth_user_id=$2", [workspaceB, userId])
      await expect(selectWorkspaceForUser(userId, workspaceB)).rejects.toThrow()
      await expect(home(cookie)).resolves.toMatchObject({ workspaceId: 1 })
      await execute("UPDATE members SET status='active' WHERE workspace_id=$1 AND auth_user_id=$2", [workspaceB, userId])
      await execute('DELETE FROM account_workspace_preferences WHERE auth_user_id=$1', [userId])
      await expect(home(freshCookie)).resolves.toMatchObject({ workspaceId: 1 })
      await expect(home(cookie)).resolves.toMatchObject({ workspaceId: workspaceB })
      await execute("UPDATE members SET status='inactive' WHERE workspace_id=1 AND discord_subject=$1", [subject])
      const active = await completeDiscordOAuth(await startDiscordOAuth(), subject)
      await expect(getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: sessionCookie(active) } }))).resolves.toMatchObject({ workspaceId: workspaceB, role: 'member' })
    } finally {
      await execute('DELETE FROM enrollment_intents WHERE invitation_id IN (SELECT id FROM invitations WHERE workspace_id=$1)', [workspaceB])
      await execute('DELETE FROM invitations WHERE workspace_id=$1', [workspaceB])
      await execute('DELETE FROM members WHERE workspace_id=$1', [workspaceB])
      await execute('DELETE FROM guild_workspaces WHERE id=$1', [workspaceB])
    }
  })

  it('redeems an admin invitation only for its bound Discord subject in its own guild', async () => {
    const owner = '100000000000000117'
    const original = (await query<{ setup_subject: string | null }>('SELECT setup_subject FROM guild_workspaces WHERE id=1'))[0]!.setup_subject
    try {
      await execute('UPDATE guild_workspaces SET setup_subject=$1 WHERE id=1', [owner])
      const invite = await seedEnrollmentInvitation(1)
      await execute('UPDATE invitations SET admin_subject=$1 WHERE id=$2', [owner, invite.id])
      const intent = await beginEnrollment(invite.token)
      await completeDiscordOAuth(await startDiscordOAuth(intent.intentId), '100000000000000116')
      await expectCounts({ accounts: 0, members: 0, sessions: 0 })
      const ownerLogin = await completeDiscordOAuth(await startDiscordOAuth(intent.intentId), owner)
      await expect(getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: sessionCookie(ownerLogin) } }))).resolves.toMatchObject({ role: 'admin', workspaceId: 1 })
    } finally {
      await execute('UPDATE guild_workspaces SET setup_subject=$1 WHERE id=1', [original])
    }
  })

  it.each([[404, 10007], [404, 10004], [429, undefined]] as const)('keeps a guild invite available after Discord returns %i (%s)', async (status, code) => {
    const invite = await seedEnrollmentInvitation(1)
    const intent = await beginEnrollment(invite.token)
    const callback = await completeDiscordOAuth(await startDiscordOAuth(intent.intentId), '100000000000000118', status, code)
    const errors = new URL(callback.headers.get('location')!, 'http://localhost:3000').searchParams.getAll('error')
    expect(errors.includes(discordMembershipRequiredCode)).toBe(code === 10007)
    expect(errors.includes('auth_discord_lookup_failed')).toBe(code !== 10007)
    expect((await query<{ consumed_at: Date | null }>('SELECT consumed_at FROM invitations WHERE id=$1', [invite.id]))[0]?.consumed_at).toBeNull()
    await expectCounts({ accounts: 0, members: 0, sessions: 0 })
  })

  it('preserves an existing account and its session when a second enrollment cannot find the Discord member', async () => {
    const subject = '100000000000000118'
    const first = await seedEnrollmentInvitation(1)
    const login = await completeDiscordOAuth(await startDiscordOAuth((await beginEnrollment(first.token)).intentId), subject)
    const invitation = await seedEnrollmentInvitation(1)
    const callback = await completeDiscordOAuth(await startDiscordOAuth((await beginEnrollment(invitation.token)).intentId), subject, 404, 10007)
    expect(new URL(callback.headers.get('location')!, 'http://localhost:3000').searchParams.getAll('error')).toContain(discordMembershipRequiredCode)
    expect((await query<{ consumed_at: Date | null }>('SELECT consumed_at FROM invitations WHERE id=$1', [invitation.id]))[0]?.consumed_at).toBeNull()
    await expectCounts({ accounts: 1, members: 1, sessions: 1 })
    await expect(getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: sessionCookie(login) } }))).resolves.toMatchObject({ workspaceId: 1, displayName: 'Guild ' + subject })
  })

  it('deletes the current app session on sign-out', async () => {
    const invitation = await seedEnrollmentInvitation(1)
    const intent = await beginEnrollment(invitation.token)
    const activated = await completeDiscordOAuth(await startDiscordOAuth(intent.intentId), '100000000000000011')
    const cookie = sessionCookie(activated)

    const signedOut = await getAuth().handler(new Request('http://localhost:3000/api/auth/sign-out', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({}),
    }))

    expect(signedOut.ok).toBe(true)
    expect(await getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie } }))).toBeNull()
    await expectCounts({ accounts: 1, members: 1, sessions: 0 })
  })

  it.each(['revoked', 'expired'] as const)('rejects callback when the intent is %s at callback time', async (condition) => {
    const invitation = await seedEnrollmentInvitation(1)
    const intent = await beginEnrollment(invitation.token)
    const start = await startDiscordOAuth(intent.intentId)
    if (condition === 'revoked') await execute('UPDATE invitations SET revoked_at=now() WHERE id=$1', [invitation.id])
    else await execute("UPDATE enrollment_intents SET expires_at = now() - interval '1 second' WHERE id = $1", [intent.intentId])

    const response = await completeDiscordOAuth(start, condition === 'revoked' ? '100000000000000003' : '100000000000000004')
    expect(callbackLocation(response).searchParams.getAll('error')).toContain('auth_invite_unavailable')
    await expectCounts({ accounts: 0, members: 0, sessions: 0 })
  })

  it('leaves a pending auth account without a session on callback-time revocation, then recovers it through existing-account validation', async () => {
    const firstInvitation = await seedEnrollmentInvitation(1)
    const firstIntent = await beginEnrollment(firstInvitation.token)
    await execute(`
      CREATE OR REPLACE FUNCTION oauth_test_revoke_invitation_after_account_insert() RETURNS trigger AS $$
      BEGIN
        IF NEW.provider_id = 'discord' THEN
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
      const failed = await completeDiscordOAuth(await startDiscordOAuth(firstIntent.intentId), '100000000000000005')
      expect(failed.status).toBeGreaterThanOrEqual(300)
      await expectCounts({ accounts: 1, members: 0, sessions: 0 })
    } finally {
      await execute('DROP TRIGGER IF EXISTS oauth_test_revoke_invitation_after_account_insert ON account; DROP FUNCTION IF EXISTS oauth_test_revoke_invitation_after_account_insert()')
    }

    const secondInvitation = await seedEnrollmentInvitation(1)
    const secondIntent = await beginEnrollment(secondInvitation.token)
    const recovered = await completeDiscordOAuth(await startDiscordOAuth(secondIntent.intentId), '100000000000000005')
    expect(recovered.status).toBeGreaterThanOrEqual(300)
    expect(await getViewerForRequest(new Request('http://localhost:3000/', { headers: { cookie: sessionCookie(recovered) } }))).toMatchObject({ displayName: 'Guild 100000000000000005' })
    await expectCounts({ accounts: 1, members: 1, sessions: 1 })
  })

  it('denies pending identities without a live intent and denies inactive identities even with a new intent', async () => {
    await execute("INSERT INTO \"user\" (id, name, email) VALUES ('pending-user', 'pending', 'pending@discord.placeholder.invalid')")
    await execute("INSERT INTO account (id, account_id, provider_id, user_id) VALUES ('pending-account', '100000000000000006', 'discord', 'pending-user')")
    const pending = await completeDiscordOAuth(await startDiscordOAuth(), '100000000000000006')
    expect(callbackLocation(pending).searchParams.getAll('error')).toContain('auth_signup_required')
    expect((await query<{ readonly count: string }>('SELECT count(*) FROM session'))[0]?.count).toBe('0')

    await execute("INSERT INTO \"user\" (id, name, email) VALUES ('inactive-user', 'inactive', 'inactive@discord.placeholder.invalid')")
    await execute("INSERT INTO account (id, account_id, provider_id, user_id) VALUES ('inactive-account', '100000000000000007', 'discord', 'inactive-user')")
    await execute("INSERT INTO members (auth_user_id, discord_subject, display_name, status) VALUES ('inactive-user', '100000000000000007', 'inactive', 'inactive')")
    const invitation = await seedEnrollmentInvitation(1)
    const inactive = await completeDiscordOAuth(await startDiscordOAuth((await beginEnrollment(invitation.token)).intentId), '100000000000000007')
    expect(callbackLocation(inactive).searchParams.getAll('error')).toContain('auth_inactive_member')
    const plainLogin = await completeDiscordOAuth(await startDiscordOAuth(), '100000000000000007')
    expect(callbackLocation(plainLogin).searchParams.getAll('error')).toContain('auth_inactive_member')
    expect((await query<{ readonly count: string }>('SELECT count(*) FROM session'))[0]?.count).toBe('0')
    expect((await query<{ readonly consumed_at: Date | null }>('SELECT consumed_at FROM invitations WHERE id = $1', [invitation.id]))[0]?.consumed_at).toBeNull()
  })

  it('serializes callbacks so one invitation activates only one Discord identity', async () => {
    const invitation = await seedEnrollmentInvitation(1)
    const [firstIntent, secondIntent] = await Promise.all([beginEnrollment(invitation.token), beginEnrollment(invitation.token)])
    const responses = await completeDiscordOAuthConcurrently([
      { start: await startDiscordOAuth(firstIntent.intentId), discordSubject: '100000000000000008' },
      { start: await startDiscordOAuth(secondIntent.intentId), discordSubject: '100000000000000009' },
    ])

    expect(responses.filter((response) => response.status >= 300 && response.status < 400)).toHaveLength(2)
    await expectCounts({ accounts: 2, members: 1, sessions: 1 })
    expect((await query<{ readonly count: string }>('SELECT count(*) FROM invitations WHERE consumed_at IS NOT NULL'))[0]?.count).toBe('1')
  })

  it('keeps the Discord provider-account mapping unique during concurrent same-identity callbacks', async () => {
    const firstInvitation = await seedEnrollmentInvitation(1)
    const secondInvitation = await seedEnrollmentInvitation(1)
    const [firstIntent, secondIntent] = await Promise.all([beginEnrollment(firstInvitation.token), beginEnrollment(secondInvitation.token)])
    const responses = await completeDiscordOAuthConcurrently([
      { start: await startDiscordOAuth(firstIntent.intentId), discordSubject: '100000000000000010' },
      { start: await startDiscordOAuth(secondIntent.intentId), discordSubject: '100000000000000010' },
    ])

    expect(responses.filter((response) => response.status >= 300 && response.status < 400)).toHaveLength(2)
    expect((await query<{ readonly count: string }>("SELECT count(*) FROM account WHERE provider_id = 'discord' AND account_id = '100000000000000010'"))[0]?.count).toBe('1')
    expect((await query<{ readonly count: string }>("SELECT count(*) FROM members WHERE discord_subject = '100000000000000010'"))[0]?.count).toBe('1')
    expect((await query<{ readonly count: string }>('SELECT count(*) FROM invitations WHERE consumed_at IS NOT NULL'))[0]?.count).toBe('1')
    expect(Number((await query<{ readonly count: string }>('SELECT count(*) FROM session'))[0]?.count)).toBeGreaterThanOrEqual(1)
  })

  it('does not expose disabled or non-Discord Better Auth routes as an enrollment bypass', async () => {
    const paths = ['/link-social', '/unlink-account', '/get-access-token', '/refresh-token', '/account-info', '/sign-in/social']
    for (const path of paths) {
      const response = await getAuth().handler(new Request(`http://localhost:3000/api/auth${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(path === '/sign-in/social' ? { provider: 'kakao' } : {}),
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
