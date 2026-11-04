import { createHmac, randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { migrateDatabase } from '../../src/db/migrate'

const connectionString = 'postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test'
const authSecret = 't03-browser-fixture-secret-for-local-test-only'

export type BrowserMember = {
  readonly displayName: string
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
    await client.query('TRUNCATE enrollment_intents, invitations, members, account, session, verification, "user" CASCADE')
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
  const userId = randomUUID()
  const sessionToken = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('TRUNCATE enrollment_intents, invitations, members, account, session, verification, "user" CASCADE')
    await client.query('INSERT INTO "user" (id, name, email, image) VALUES ($1, $2, $3, $4)', [userId, displayName, `${userId}@discord.placeholder.invalid`, imageUrl ?? null])
    await client.query('INSERT INTO account (id, account_id, provider_id, user_id) VALUES ($1, $2, $3, $4)', [randomUUID(), `subject-${userId}`, 'discord', userId])
    if (state !== 'pending') {
      await client.query('INSERT INTO members (auth_user_id, discord_subject, display_name, profile_image_url, status, role) VALUES ($1, $2, $3, $4, $5, $6)', [userId, `subject-${userId}`, displayName, imageUrl ?? null, state, role])
    }
    if (!revokedSession) await client.query("INSERT INTO session (id, expires_at, token, user_id) VALUES ($1, now() + interval '1 hour', $2, $3)", [randomUUID(), sessionToken, userId])
  } finally {
    await client.end()
  }
  const signature = createHmac('sha256', authSecret).update(sessionToken).digest('base64')
  return { cookie: `${sessionToken}.${signature}`, member: { displayName, role } }
}

export async function seedBrowserMember({ displayName, imageUrl, role }: { readonly displayName: string; readonly imageUrl?: string; readonly role: BrowserMember['role'] }): Promise<{ readonly cookie: string; readonly member: BrowserMember }> {
  return seedBrowserSession({ displayName, imageUrl, role, state: 'active' })
}

export async function applySessionCookie({ page, cookie }: { readonly page: { context(): { addCookies(cookies: readonly { readonly name: string; readonly value: string; readonly url: string }[]): Promise<void> } }; readonly cookie: string }): Promise<void> {
  await page.context().addCookies([{ name: 'better-auth.session_token', url: 'http://127.0.0.1:3100', value: cookie }])
}
