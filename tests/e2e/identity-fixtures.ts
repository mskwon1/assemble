import { createHmac, randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { migrateDatabase } from '../../src/db/migrate'
import { browserTestAuthSecret } from '../../playwright.shared'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

export type BrowserMember = {
  readonly displayName: string
  readonly id: string | null
  readonly role: 'admin' | 'member'
}

export type BrowserSessionState = 'active' | 'inactive' | 'pending'

export async function prepareBrowserDatabase(): Promise<void> {
  process.env.TEST_DATABASE_URL = connectionString
  await migrateDatabase({ purpose: 'test' })
}

export async function resetBrowserDatabase(): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await client.query('TRUNCATE enrollment_intents, invitations, members, account, session, verification, "user" CASCADE')
        await client.query("UPDATE guild_workspaces SET guild_id='browser-test-guild',channel_id='browser-test-channel',name='브라우저 테스트 서버' WHERE id=1")
        break
      } catch (error: unknown) {
        // A previous page's in-flight read can conflict with this test-only cleanup.
        const deadlock = typeof error === 'object' && error !== null && 'code' in error && error.code === '40P01'
        if (!deadlock || attempt >= 2) throw error
      }
    }
  } finally {
    await client.end()
  }
}

export async function invitationCount(): Promise<number> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    return Number((await client.query<{ readonly count: string }>('SELECT count(*) FROM invitations')).rows[0]?.count ?? 0)
  } finally {
    await client.end()
  }
}

export async function seedBrowserSession({ displayName, imageUrl, revokedSession = false, role, state }: { readonly displayName: string; readonly imageUrl?: string; readonly revokedSession?: boolean; readonly role: BrowserMember['role']; readonly state: BrowserSessionState }): Promise<{ readonly cookie: string; readonly member: BrowserMember }> {
  await resetBrowserDatabase()
  return createBrowserSession({ displayName, imageUrl, revokedSession, role, state })
}

export async function seedAdditionalBrowserMember({ displayName, imageUrl, role }: { readonly displayName: string; readonly imageUrl?: string; readonly role: BrowserMember['role'] }): Promise<{ readonly cookie: string; readonly member: BrowserMember }> {
  return createBrowserSession({ displayName, imageUrl, role, state: 'active' })
}

export async function seedReadyBrowserMember({ displayName, imageUrl, role }: { readonly displayName: string; readonly imageUrl?: string; readonly role: BrowserMember['role'] }): Promise<{ readonly cookie: string; readonly member: BrowserMember }> {
  const seeded = await seedBrowserMember({ displayName, imageUrl, role })
  if (!seeded.member.id) throw new Error('Ready browser fixture requires a member.')
  await markDiscordReady(seeded.member.id)
  return seeded
}

export async function seedAdditionalReadyBrowserMember({ displayName, imageUrl, role }: { readonly displayName: string; readonly imageUrl?: string; readonly role: BrowserMember['role'] }): Promise<{ readonly cookie: string; readonly member: BrowserMember }> {
  const seeded = await seedAdditionalBrowserMember({ displayName, imageUrl, role })
  if (!seeded.member.id) throw new Error('Ready browser fixture requires a member.')
  await markDiscordReady(seeded.member.id)
  return seeded
}

async function createBrowserSession({ displayName, imageUrl, revokedSession = false, role, state }: { readonly displayName: string; readonly imageUrl?: string; readonly revokedSession?: boolean; readonly role: BrowserMember['role']; readonly state: BrowserSessionState }): Promise<{ readonly cookie: string; readonly member: BrowserMember }> {
  const userId = randomUUID()
  const sessionToken = randomUUID()
  let memberId: string | undefined
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO "user" (id, name, email, image) VALUES ($1, $2, $3, $4)', [userId, displayName, `${userId}@discord.placeholder.invalid`, imageUrl ?? null])
    await client.query('INSERT INTO account (id, account_id, provider_id, user_id) VALUES ($1, $2, $3, $4)', [randomUUID(), `subject-${userId}`, 'discord', userId])
    if (state !== 'pending') {
      const member = await client.query<{ readonly id: string }>('INSERT INTO members (auth_user_id, discord_subject, display_name, profile_image_url, status, role) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id', [userId, `subject-${userId}`, displayName, imageUrl ?? null, state, role])
      memberId = member.rows[0]?.id
    }
    if (!revokedSession) await client.query("INSERT INTO session (id, expires_at, token, user_id) VALUES ($1, now() + interval '1 hour', $2, $3)", [randomUUID(), sessionToken, userId])
  } finally {
    await client.end()
  }
  const signature = createHmac('sha256', browserTestAuthSecret).update(sessionToken).digest('base64')
  return { cookie: `${sessionToken}.${signature}`, member: { displayName, id: memberId ?? null, role } }
}

export async function seedBrowserMember({ displayName, imageUrl, role }: { readonly displayName: string; readonly imageUrl?: string; readonly role: BrowserMember['role'] }): Promise<{ readonly cookie: string; readonly member: BrowserMember }> {
  return seedBrowserSession({ displayName, imageUrl, role, state: 'active' })
}

async function markDiscordReady(memberId: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query("INSERT INTO discord_delivery_preferences (member_id, generation, consent_at, confirmed_at) VALUES ($1, 1, now() - interval '2 minutes', now() - interval '2 minutes')", [memberId])
  } finally {
    await client.end()
  }
}

export async function applySessionCookie({ page, cookie, origin = 'http://127.0.0.1:3100' }: { readonly page: { context(): { addCookies(cookies: readonly { readonly name: string; readonly value: string; readonly url: string }[]): Promise<void> } }; readonly cookie: string; readonly origin?: string }): Promise<void> {
  await page.context().addCookies([{ name: 'better-auth.session_token', url: origin, value: cookie }])
}
