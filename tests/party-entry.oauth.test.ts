import { describe, expect, it } from 'vitest'
import { getAuth } from '../src/modules/identity/auth.js'
import { enrollmentFlowHeader, partyEntryHeader } from '../src/lib/enrollment.js'
import { beginEnrollment, partyWorkspaceIcon } from '../src/modules/identity/service.js'
import {
  completeDiscordOAuth, completeDiscordOAuthConcurrently, execute, installOAuthFixture, query,
  seedEnrollmentInvitation, sessionCookie, startDiscordOAuth,
} from './helpers/oauth-fixture.js'

const subject = '100000000000000502'
const origin = 'http://localhost:3000'
const start = (path: string) => startDiscordOAuth(undefined, undefined, path, 'party')
const location = (response: Response) => new URL(response.headers.get('location')!, origin)

async function createParty() {
  await execute(`INSERT INTO "user" (id,name,email) VALUES ('host','Host','host@example.invalid')`)
  await execute("INSERT INTO members(auth_user_id,discord_subject,display_name) VALUES('host','100000000000000501','Host')")
  await execute("INSERT INTO steam_games(app_id,name) VALUES(30210998,'Login fixture') ON CONFLICT DO NOTHING")
  const [party] = await query<{ id: string }>(`INSERT INTO events(game_app_id,host_member_id,period_kind,minimum,capacity,duration_minutes)
    SELECT 30210998,id,'undecided',2,4,60 FROM members WHERE auth_user_id='host' RETURNING id`)
  return '/parties/' + party!.id
}

describe('party entry through the Discord OAuth callback', () => {
  installOAuthFixture()

  it('resolves the linked workspace icon only for an existing party and a valid Discord hash', async () => {
    const eventId = (await createParty()).split('/')[2]!
    const original = (await query<{icon_hash: string | null}>('SELECT icon_hash FROM guild_workspaces WHERE id=1'))[0]!
    const hash = '9f'.repeat(16)
    try {
      await execute('UPDATE guild_workspaces SET icon_hash=$1 WHERE id=1', [hash])
      expect(await partyWorkspaceIcon(eventId)).toBe('https://cdn.discordapp.com/icons/600000000000000121/' + hash + '.png?size=128')
      await execute("UPDATE guild_workspaces SET icon_hash='https://invalid.example' WHERE id=1")
      expect(await partyWorkspaceIcon(eventId)).toBeNull()
      await execute('UPDATE guild_workspaces SET icon_hash=$1 WHERE id=1', [hash])
      await execute("UPDATE events SET phase='cancelled',removed_at=now(),removed_by_member_id=host_member_id WHERE id=$1", [eventId])
      expect(await partyWorkspaceIcon(eventId)).toBeNull()
    } finally {
      await execute('UPDATE guild_workspaces SET icon_hash=$1 WHERE id=1', [original.icon_hash])
    }
  })

  it('uses one OAuth flow for a new member without invites and keeps roles on repeat visits', async () => {
    const path = await createParty()
    await execute("UPDATE events SET recruitment_mode='invite' WHERE id=$1", [path.split('/')[2]])
    const response = await completeDiscordOAuth(await start(path), subject)
    expect(location(response).pathname).toBe(path)
    expect(sessionCookie(response)).toContain('session_token=')
    expect(await query('SELECT workspace_id,role,status FROM members WHERE discord_subject=$1', [subject]))
      .toEqual([{ workspace_id: 1, role: 'member', status: 'active' }])
    for (const table of ['invitations','enrollment_intents','event_participations','event_recruitment_invitations','discord_delivery_preferences']) {
      expect(await query('SELECT 1 FROM ' + table)).toHaveLength(0)
    }
    await execute("UPDATE members SET role='admin' WHERE discord_subject=$1", [subject])
    const again = await completeDiscordOAuth(await start(path), subject, 429)
    expect(location(again).pathname).toBe(path)
    expect(sessionCookie(again)).toContain('session_token=')
    expect(await query('SELECT role FROM members WHERE discord_subject=$1', [subject])).toEqual([{ role: 'admin' }])
  })

  it.each([[404,10007,'discord_server_membership_required'],[404,10004,'auth_discord_lookup_failed'],[429,undefined,'auth_discord_lookup_failed']] as const)(
    'denies uncertain or absent membership (%i %s) before provisioning', async (status, code, expected) => {
      const path = await createParty()
      const response = await completeDiscordOAuth(await start(path), subject, status, code)
      expect(location(response).searchParams.get('returnTo')).toBe(path)
      expect(location(response).searchParams.getAll('error')).toContain(expected)
      expect(await query('SELECT 1 FROM account')).toEqual([])
      expect(await query('SELECT 1 FROM session')).toEqual([])
      expect(await query('SELECT 1 FROM members WHERE discord_subject=$1',[subject])).toEqual([])
    })

  it('rejects deleted or forged targets and does not grant signup from additionalData', async () => {
    const path = await createParty()
    const forged = await startDiscordOAuth(undefined, undefined, path, 'forged')
    expect(location(await completeDiscordOAuth(forged, subject)).searchParams.getAll('error')).toContain('auth_signup_required')
    const pending = await start(path)
    await execute("UPDATE events SET phase='cancelled',removed_at=now(),removed_by_member_id=host_member_id WHERE id=$1", [path.split('/')[2]])
    expect(location(await completeDiscordOAuth(pending, subject)).searchParams.getAll('error')).toContain('auth_party_unavailable')
    expect(await query('SELECT 1 FROM account')).toEqual([])
    expect(await query('SELECT 1 FROM session')).toEqual([])
  })

  it('recovers a pending account without a session if the target disappears after account creation', async () => {
    const path = await createParty()
    await execute(`CREATE OR REPLACE FUNCTION party_entry_test_remove() RETURNS trigger AS $$
      BEGIN
        UPDATE events SET phase='cancelled',removed_at=now(),removed_by_member_id=host_member_id WHERE id='${path.split('/')[2]}';
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER party_entry_test_remove AFTER INSERT ON account FOR EACH ROW EXECUTE FUNCTION party_entry_test_remove();`)
    try {
      const denied = await completeDiscordOAuth(await start(path), subject)
      expect(location(denied).searchParams.getAll('error')).toContain('auth_party_unavailable')
      expect(await query('SELECT 1 FROM account')).toHaveLength(1)
      expect(await query('SELECT 1 FROM session')).toHaveLength(0)
      expect(await query('SELECT 1 FROM members WHERE discord_subject=$1',[subject])).toHaveLength(0)
      await execute("UPDATE events SET phase='uncoordinated',removed_at=NULL,removed_by_member_id=NULL WHERE id=$1", [path.split('/')[2]])
      const retried = await completeDiscordOAuth(await start(path), subject)
      expect(location(retried).pathname).toBe(path)
      expect(sessionCookie(retried)).toContain('session_token=')
    } finally {
      await execute('DROP TRIGGER IF EXISTS party_entry_test_remove ON account; DROP FUNCTION IF EXISTS party_entry_test_remove()')
    }
  })

  it('checks the exact origin and rejects overrides, mixed enrollment and other routes', async () => {
    const path = await createParty()
    const attempt = (callbackURL: string, options: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
      getAuth().handler(new Request(origin + '/api/auth/sign-in/social', {
        method: 'POST', headers: { 'content-type': 'application/json', origin, [partyEntryHeader]: 'continue', ...headers },
        body: JSON.stringify({ provider: 'discord', callbackURL, ...options }),
      }))
    for (const invalid of ['/', '/parties/new', path + '/edit', path + '?x=1', '//example.com' + path, path + '\n']) {
      expect((await attempt(invalid)).status).toBeGreaterThanOrEqual(400)
    }
    expect((await attempt(path, {}, { origin: 'https://example.invalid' })).status).toBeGreaterThanOrEqual(400)
    expect((await attempt(path, {}, { [enrollmentFlowHeader]: 'anything' })).status).toBe(400)
    expect((await attempt(path, { newUserCallbackURL: '/' })).status).toBe(400)
    expect((await attempt(path, { idToken: { token: 'example' } })).status).toBe(400)
    expect(await query('SELECT 1 FROM account')).toEqual([])
  })

  it('handles concurrent tabs of another guild admin and refuses inactive membership in the target guild', async () => {
    const path = await createParty()
    const [other] = await query<{id: number}>("INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES('600000000000000598','600000000000000599','Second') RETURNING id")
    const id = other!.id
    try {
      const invite = await seedEnrollmentInvitation(id)
      const auth = await startDiscordOAuth((await beginEnrollment(invite.token)).intentId)
      await completeDiscordOAuth(auth, subject)
      await execute("UPDATE members SET role='admin' WHERE workspace_id=$1",[id])
      const a = await start(path)
      const b = await start(path)
      const cookies = a.cookies + '; ' + b.cookies
      const responses = await completeDiscordOAuthConcurrently([a,b].map(entry => ({ start: { ...entry, cookies }, discordSubject: subject })))
      for (const response of responses) expect(location(response).pathname).toBe(path)
      expect(await query('SELECT workspace_id,role FROM members WHERE discord_subject=$1 ORDER BY workspace_id',[subject]))
        .toEqual([{ workspace_id: 1, role: 'member' }, { workspace_id: id, role: 'admin' }])
      await execute("UPDATE members SET status='inactive' WHERE discord_subject=$1 AND workspace_id=1",[subject])
      const inactive = await completeDiscordOAuth(await start(path), subject)
      expect(location(inactive).searchParams.getAll('error')).toContain('auth_inactive_member')
      expect(sessionCookie(inactive)).not.toContain('session_token=')
      expect(await query("SELECT 1 FROM members WHERE workspace_id=1 AND status='active' AND discord_subject=$1",[subject])).toEqual([])
    } finally {
      await execute('DELETE FROM enrollment_intents WHERE invitation_id IN (SELECT id FROM invitations WHERE workspace_id=$1)', [id])
      await execute('DELETE FROM invitations WHERE workspace_id=$1',[id])
      await execute('DELETE FROM members WHERE workspace_id=$1',[id])
      await execute('DELETE FROM guild_workspaces WHERE id=$1',[id])
    }
  })
})
