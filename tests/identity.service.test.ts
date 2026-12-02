import { enrollmentCookieName, enrollmentFlow } from '../src/modules/identity/enrollment-flow.server.js'
import { enrollmentFlowHeader } from '../src/lib/enrollment.js'
import { bindTestWorkspace } from './helpers/workspace-fixture.js'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url'
import { migrateDatabase } from '../src/db/migrate'
import { getAuth, resetAuthForTesting } from '../src/modules/identity/auth'
import { IdentityError, activateMember as activateWithLookup, beginEnrollment, createInvitation, listActiveMembers, promoteAdministrator, revokeInvitation } from '../src/modules/identity/service'
import { getViewerForRequest } from '../src/server/identity.functions'
import { handleInvitationRequest } from '../src/routes/invite/$token'

const activateMember = (input: Parameters<typeof activateWithLookup>[0]) => activateWithLookup(input, async subject => ({ subject }))

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

async function resetIdentityTables(): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('TRUNCATE enrollment_intents, invitations, members, account, session, verification, "user" CASCADE')
  } finally {
    await client.end()
  }
}

async function createAuthUser(id: string, discordSubject = id): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3)', [id, id, `${id}@discord.placeholder.invalid`])
    await client.query('INSERT INTO account (id, account_id, provider_id, user_id) VALUES ($1, $2, $3, $4)', [`account-${id}`, discordSubject, 'discord', id])
  } finally {
    await client.end()
  }
}

describe('invitation activation', () => {
  let restoreWorkspace: () => Promise<void>
  beforeAll(async () => {
    await migrateDatabase({ purpose: 'test' })
    restoreWorkspace = await bindTestWorkspace('600000000000000120')
    await resetIdentityTables()
  })
  afterAll(async () => { await resetIdentityTables(); await restoreWorkspace() })

  it('allows OAuth to begin without an invite while requiring a live intent to activate a new Discord account', async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-long-enough-for-local-only-use'
    process.env.DISCORD_BOT_TOKEN = 'fixture-bot'
    process.env.DISCORD_CLIENT_ID = 'test-client-id'
    process.env.DISCORD_CLIENT_SECRET = 'test-client-secret'
    const invitation = await createInvitation({ workspaceId: 1 })
    const intent = await beginEnrollment(invitation.token)
    const flow = enrollmentFlow(intent.intentId)
    const request = (cookie?: string) => new Request('http://localhost:3000/api/auth/sign-in/social', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie, [enrollmentFlowHeader]: flow } : {}) },
      body: JSON.stringify({ provider: 'discord' }),
    })
    const noIntent = await getAuth().handler(request())
    expect(noIntent.status).toBe(200)
    expect((await noIntent.json() as { readonly url: string }).url).toContain('discord.com/api/oauth2/authorize')
    await resetAuthForTesting()
    const response = await getAuth().handler(request(enrollmentCookieName(flow) + '=' + intent.intentId))
    expect(response.status).toBe(200)
    const payload = await response.json() as { readonly url: string }
    expect(payload.url).toContain('discord.com/api/oauth2/authorize')
    const state = new URL(payload.url).searchParams.get('state')
    expect(state).toBeTruthy()
    const stateCookie = response.headers.get('set-cookie')
    expect(stateCookie).toBeTruthy()
    const originalFetch = globalThis.fetch
    globalThis.fetch = async (input) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.includes('/api/oauth2/token')) return Response.json({ access_token: 'test-token', token_type: 'bearer' })
      if (url.includes('/members/100000000000000051')) return Response.json({ user: { id: '100000000000000051', username: 'discord-user' } })
      if (url.includes('/users/%40me')) return Response.json({ id: '100000000000000051', username: 'discord-user', global_name: 'Discord 친구', avatar: null, discriminator: '0' })
      throw new Error(`Unexpected provider request: ${url}`)
    }
    try {
      const callback = await getAuth().handler(new Request(`http://localhost:3000/api/auth/callback/discord?iss=https%3A%2F%2Fdiscord.com&code=test-code&state=${encodeURIComponent(state!)}`, {
        headers: { cookie: stateCookie! },
      }))
      expect(callback.status).toBeGreaterThanOrEqual(300)
      expect(callback.status).toBeLessThan(400)
      expect((await listActiveMembers(1)).some((member) => member.discordSubject === '100000000000000051')).toBe(true)
      const sessionCookies = callback.headers.getSetCookie()
      expect(sessionCookies).not.toHaveLength(0)
      const cookieHeader = sessionCookies.map((cookie) => cookie.slice(0, cookie.indexOf(';'))).join('; ')
      const viewerRequest = new Request('http://localhost:3000/', { headers: { cookie: cookieHeader } })
      await expect(getViewerForRequest(viewerRequest)).resolves.toMatchObject({ displayName: 'Discord 친구', role: 'member' })
      await deleteSessionsForDiscordSubject('100000000000000051')
      await expect(getViewerForRequest(viewerRequest)).resolves.toBeNull()
    } finally {
      globalThis.fetch = originalFetch
    }
    await resetAuthForTesting()
  })

  it('consumes one invite once and promotes only its exact active subject', async () => {
    const invitation = await createInvitation({ workspaceId: 1 })
    const intent = await beginEnrollment(invitation.token)
    await createAuthUser('user-1', 'discord-1')
    const member = await activateMember({ authUserId: 'user-1', intentId: intent.intentId, discordSubject: 'discord-1', displayName: '친구' })
    expect(member.role).toBe('member')
    await expect(beginEnrollment(invitation.token)).rejects.toBeInstanceOf(IdentityError)
    await expect(promoteAdministrator('other-subject', 1)).rejects.toBeInstanceOf(IdentityError)
    await promoteAdministrator('discord-1', 1)
    expect((await listActiveMembers(1)).find((member) => member.discordSubject === 'discord-1')?.role).toBe('admin')
  })

  it('rejects revoked invitation and only lets one concurrent activation consume it', async () => {
    const revoked = await createInvitation({ workspaceId: 1 })
    const revokedIntent = await beginEnrollment(revoked.token)
    await revokeInvitation(await invitationId(revokedIntent.intentId), 1)
    await createAuthUser('user-2', 'discord-2')
    await expect(activateMember({ authUserId: 'user-2', intentId: revokedIntent.intentId, discordSubject: 'discord-2', displayName: '친구' })).rejects.toBeInstanceOf(IdentityError)

    const invitation = await createInvitation({ workspaceId: 1 })
    const first = await beginEnrollment(invitation.token)
    const second = await beginEnrollment(invitation.token)
    await Promise.all([createAuthUser('user-3', 'discord-3'), createAuthUser('user-4', 'discord-4')])
    const results = await Promise.allSettled([
      activateMember({ authUserId: 'user-3', intentId: first.intentId, discordSubject: 'discord-3', displayName: '첫째' }),
      activateMember({ authUserId: 'user-4', intentId: second.intentId, discordSubject: 'discord-4', displayName: '둘째' }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  })

  it('rejects expired intents, inactive members, and mismatched persisted Discord accounts', async () => {
    const expired = await createInvitation({ workspaceId: 1 })
    const expiredIntent = await beginEnrollment(expired.token)
    await createAuthUser('expired-user', 'expired-subject')
    await expireIntent(expiredIntent.intentId)
    await expect(activateMember({ authUserId: 'expired-user', intentId: expiredIntent.intentId, discordSubject: 'expired-subject', displayName: '만료' })).rejects.toBeInstanceOf(IdentityError)

    const inactive = await createInvitation({ workspaceId: 1 })
    const inactiveIntent = await beginEnrollment(inactive.token)
    await createAuthUser('inactive-user', 'inactive-subject')
    await createInactiveMember('inactive-user', 'inactive-subject')
    await expect(activateMember({ authUserId: 'inactive-user', intentId: inactiveIntent.intentId, discordSubject: 'inactive-subject', displayName: '비활성' })).rejects.toBeInstanceOf(IdentityError)

    const mismatched = await createInvitation({ workspaceId: 1 })
    const mismatchedIntent = await beginEnrollment(mismatched.token)
    await createAuthUser('mismatch-user', 'stored-subject')
    await expect(activateMember({ authUserId: 'mismatch-user', intentId: mismatchedIntent.intentId, discordSubject: 'callback-subject', displayName: '불일치' })).rejects.toBeInstanceOf(IdentityError)
  })

  it('ignores a stale enrollment cookie when starting OAuth for a returning member', async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-long-enough-for-local-only-use'
    process.env.DISCORD_BOT_TOKEN = 'fixture-bot'
    process.env.DISCORD_CLIENT_ID = 'test-client-id'
    process.env.DISCORD_CLIENT_SECRET = 'test-client-secret'
    const invitation = await createInvitation({ workspaceId: 1 })
    const intent = await beginEnrollment(invitation.token)
    await expireIntent(intent.intentId)
    await resetAuthForTesting()
    try {
      const response = await getAuth().handler(new Request('http://localhost:3000/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `enrollment_intent=${intent.intentId}` },
        body: JSON.stringify({ provider: 'discord' }),
      }))
      expect(response.status).toBe(200)
      expect((await response.json() as { readonly url: string }).url).toContain('discord.com/api/oauth2/authorize')
    } finally {
      await resetAuthForTesting()
    }
  })

  it('treats missing auth configuration as anonymous and keeps auth initialization fail-closed', async () => {
    await resetAuthForTesting()
    const secret = process.env.BETTER_AUTH_SECRET
    const clientId = process.env.DISCORD_CLIENT_ID
    const clientSecret = process.env.DISCORD_CLIENT_SECRET
    delete process.env.BETTER_AUTH_SECRET
    delete process.env.DISCORD_CLIENT_ID
    delete process.env.DISCORD_CLIENT_SECRET
    await expect(getViewerForRequest(new Request('http://localhost:3000/'))).resolves.toBeNull()
    expect(() => getAuth()).toThrow('BETTER_AUTH_SECRET is required.')
    process.env.BETTER_AUTH_SECRET = secret
    process.env.DISCORD_CLIENT_ID = clientId
    process.env.DISCORD_CLIENT_SECRET = clientSecret
  })

  it('uses secure intent cookies only for HTTPS and redirects only expected invitation failures', async () => {
    const invitation = await createInvitation({ workspaceId: 1 })
    const https = await handleInvitationRequest(new Request('https://example.test/invite/token'), invitation.token)
    expect(https.status).toBe(302)
    expect(https.headers.get('set-cookie')).toContain('; Secure')
    const http = await handleInvitationRequest(new Request('http://localhost:3000/invite/token'), invitation.token)
    expect(http.headers.get('set-cookie')).not.toContain('; Secure')
    const unavailable = await handleInvitationRequest(new Request('http://localhost:3000/invite/missing'), 'missing')
    expect(unavailable.headers.get('location')).toBe('http://localhost:3000/login?enrollment=invalid')

    const databaseUrl = process.env.DATABASE_URL
    process.env.DATABASE_URL = 'not-a-database-url'
    try {
      await expect(handleInvitationRequest(new Request('http://localhost:3000/invite/failure'), invitation.token)).rejects.toThrow('DATABASE_URL must be a valid PostgreSQL URL.')
    } finally {
      process.env.DATABASE_URL = databaseUrl
    }
  })

})

async function invitationId(intentId: string): Promise<string> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    return (await client.query<{ readonly invitation_id: string }>('SELECT invitation_id FROM enrollment_intents WHERE id = $1', [intentId])).rows[0]!.invitation_id
  } finally {
    await client.end()
  }
}

async function expireIntent(intentId: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query("UPDATE enrollment_intents SET expires_at = now() - interval '1 second' WHERE id = $1", [intentId])
  } finally {
    await client.end()
  }
}

async function createInactiveMember(authUserId: string, discordSubject: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query("INSERT INTO members (auth_user_id, discord_subject, display_name, status) VALUES ($1, $2, '비활성', 'inactive')", [authUserId, discordSubject])
  } finally {
    await client.end()
  }
}

async function deleteSessionsForDiscordSubject(discordSubject: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query("DELETE FROM session WHERE user_id = (SELECT user_id FROM account WHERE provider_id = 'discord' AND account_id = $1)", [discordSubject])
  } finally {
    await client.end()
  }
}
