import { createHash, randomBytes } from 'node:crypto'
import { bindTestWorkspace } from './workspace-fixture.js'
import { Client } from 'pg'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../../src/db/database-url.js'
import { migrateDatabase } from '../../src/db/migrate.js'
import { getAuth, resetAuthForTesting } from '../../src/modules/identity/auth.js'
import { enrollmentCookieName, enrollmentFlow } from '../../src/modules/identity/enrollment-flow.server.js'
import { enrollmentFlowHeader, partyEntryHeader } from '../../src/lib/enrollment.js'

export const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })

export type OAuthStart = {
  readonly challenge: string
  readonly cookies: string
  readonly state: string
}

function cookiePairs(response: Response): string {
  return response.headers.getSetCookie()
    .map((value) => value.slice(0, value.indexOf(';')))
    .filter(Boolean)
    .join('; ')
}

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<readonly T[]> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    return (await client.query<T>(sql, values)).rows
  } finally {
    await client.end()
  }
}

export async function execute(sql: string, values: unknown[] = []): Promise<void> {
  await query(sql, values)
}

export async function seedEnrollmentInvitation(workspaceId: number) {
  const token = randomBytes(32).toString('base64url')
  const [invitation] = await query<{ id: string }>(
    "INSERT INTO invitations(workspace_id, token_hash, expires_at) VALUES ($1,$2,now() + interval '7 days') RETURNING id",
    [workspaceId, createHash('sha256').update(token).digest('hex')])
  return { id: invitation!.id, token }
}

export async function resetIdentityTables(): Promise<void> {
  await execute('TRUNCATE enrollment_intents, invitations, members, account, session, verification, "user" CASCADE')
}

export function configureOAuthEnvironment(): void {
  process.env.DATABASE_URL = connectionString
  process.env.BETTER_AUTH_URL = 'http://localhost:3000'
  process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-long-enough-for-local-only-use'
  process.env.DISCORD_BOT_TOKEN = 'fixture-bot'
  process.env.DISCORD_CLIENT_ID = 'test-discord-client-id'
  process.env.DISCORD_CLIENT_SECRET = 'test-discord-client-secret'
}

export async function startDiscordOAuth(enrollmentIntentId?: string, browserCookies?: string, destination?: string, entry?: 'party' | 'forged'): Promise<OAuthStart> {
  await resetAuthForTesting()
  const flow = enrollmentIntentId && enrollmentFlow(enrollmentIntentId)
  const cookie = browserCookies ?? (flow ? enrollmentCookieName(flow) + '=' + enrollmentIntentId : '')
  const response = await getAuth().handler(new Request('http://localhost:3000/api/auth/sign-in/social', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(entry === 'party' ? { origin: 'http://localhost:3000', [partyEntryHeader]: 'continue' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(flow ? { [enrollmentFlowHeader]: flow } : {}),
    },
    body: JSON.stringify({ provider: 'discord', callbackURL: destination ?? '/',
      ...(entry === 'forged' ? { additionalData: { partyEntry: destination, serverContext: { partyEntry: destination } } } : {}),
      ...(destination ? { errorCallbackURL: '/login?' + new URLSearchParams({ returnTo: destination }) } : {}) }),
  }))
  expect(response.status).toBe(200)
  const body = await response.json() as { readonly url: string }
  const params = new URL(body.url).searchParams
  expect(params.get('scope')).toBe('identify')
  expect(params.get('code_challenge_method')).toBe('S256')
  expect(params.has('code_verifier')).toBe(false)
  const challenge = params.get('code_challenge')
  expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/)
  const state = params.get('state')
  expect(state).toBeTruthy()
  return { state: state!, challenge: challenge!, cookies: cookiePairs(response) }
}

export async function completeDiscordOAuth(start: OAuthStart, discordSubject: string, membershipStatus: 200 | 404 | 429 = 200, discordErrorCode?: number): Promise<Response> {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.includes('/guilds/') && membershipStatus !== 200) return Response.json({ code: discordErrorCode }, { status: membershipStatus })
    const guildMember = /^https:\/\/discord\.com\/api\/v10\/guilds\/\d+\/members\/(\d+)$/.exec(url)
    if (guildMember) return Response.json({ nick: 'Guild ' + guildMember[1], user: { id: guildMember[1], username: 'fixture-member', avatar: null, discriminator: '0' } })
    if (url === 'https://discord.com/api/oauth2/token') {
      const body = input instanceof Request ? await input.clone().text() : String(init?.body)
      const verifier = new URLSearchParams(body).get('code_verifier') ?? ''
      expect(createHash('sha256').update(verifier).digest('base64url')).toBe(start.challenge)
      return Response.json({ access_token: `token-${discordSubject}`, token_type: 'bearer' })
    }
    if (url === 'https://discord.com/api/users/%40me') {
      return Response.json({ id: discordSubject, username: `user-${discordSubject}`, global_name: `Discord ${discordSubject}`, avatar: null, discriminator: '0' })
    }
    throw new Error(`Unexpected external request in OAuth test: ${url}`)
  })
  try {
    return await getAuth().handler(new Request(`http://localhost:3000/api/auth/callback/discord?iss=https%3A%2F%2Fdiscord.com&code=code-${discordSubject}&state=${encodeURIComponent(start.state)}`, {
      headers: { cookie: start.cookies },
    }))
  } finally {
    fetchSpy.mockRestore()
  }
}

export async function completeDiscordOAuthConcurrently(callbacks: readonly { readonly start: OAuthStart; readonly discordSubject: string }[]): Promise<readonly Response[]> {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : undefined
    const url = request?.url ?? String(input)
    const guildMember = /^https:\/\/discord\.com\/api\/v10\/guilds\/\d+\/members\/(\d+)$/.exec(url)
    if (guildMember) return Response.json({ nick: 'Guild ' + guildMember[1], user: { id: guildMember[1], username: 'fixture-member', avatar: null, discriminator: '0' } })
    if (url === 'https://discord.com/api/oauth2/token') {
      const body = request ? await request.clone().text() : String(init?.body ?? '')
      const code = new URLSearchParams(body).get('code')
      if (!code?.startsWith('code-')) throw new Error(`Unexpected Discord token request: ${body}`)
      return Response.json({ access_token: `token-${code.slice('code-'.length)}`, token_type: 'bearer' })
    }
    if (url === 'https://discord.com/api/users/%40me') {
      const authorization = request?.headers.get('authorization') ?? (init?.headers instanceof Headers ? init.headers.get('authorization') : undefined)
      const subject = authorization?.replace(/^Bearer token-/, '')
      if (!subject) throw new Error('Discord user-info request had no test access token.')
      return Response.json({ id: subject, username: `user-${subject}`, global_name: `Discord ${subject}`, avatar: null, discriminator: '0' })
    }
    throw new Error(`Unexpected external request in OAuth test: ${url}`)
  })
  try {
    return await Promise.all(callbacks.map(({ start, discordSubject }) => getAuth().handler(new Request(`http://localhost:3000/api/auth/callback/discord?iss=https%3A%2F%2Fdiscord.com&code=code-${discordSubject}&state=${encodeURIComponent(start.state)}`, {
      headers: { cookie: start.cookies },
    }))))
  } finally {
    fetchSpy.mockRestore()
  }
}

export function sessionCookie(response: Response): string {
  return cookiePairs(response)
}

export function installOAuthFixture(): void {
  let restoreWorkspace: () => Promise<void>
  beforeEach(async () => {
    configureOAuthEnvironment()
    await migrateDatabase({ purpose: 'test' })
    restoreWorkspace = await bindTestWorkspace('600000000000000121')
    await resetAuthForTesting()
    await resetIdentityTables()
  })
  afterEach(async () => {
    await restoreWorkspace()
    await resetAuthForTesting()
    await resetIdentityTables()
  })
}
