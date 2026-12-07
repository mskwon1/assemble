import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { runDiscordChannelStatusBatch } from '../src/modules/discord-channel-status/worker.server.js'
import type { DiscordChannelStatusClient } from '../src/modules/discord-channel-status/types.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const pool = new Pool({ connectionString })
process.env.DATABASE_URL = connectionString

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const client = await pool.connect(); try { return await operation(client) } finally { client.release() } }
async function reset(): Promise<void> { await db(async (client) => { await client.query('TRUNCATE events,steam_games,members,notification_provider_controls,account,session,verification,"user" CASCADE')
    await client.query("INSERT INTO notification_provider_controls(provider) VALUES ('discord')"); await client.query('DELETE FROM discord_channel_status_settings') }) }
async function fixture(): Promise<{ readonly eventId: string; readonly participationId: string }> {
  return db(async (client) => {
    const userId = randomUUID(); const memberId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, 'status fixture', `${userId}@fixture.invalid`])
    await client.query("INSERT INTO members (id,auth_user_id,discord_subject,display_name,status,role) VALUES ($1,$2,'123456789012345678','fixture','active','admin')", [memberId, userId])
    await client.query('INSERT INTO steam_games (app_id,name,kr_price,kr_price_checked_at) VALUES (991,$1,$2,now())', ['Visible game', JSON.stringify({ kind: 'paid', currentWon: 8000, originalWon: 16000, discountPercent: 50 })])
    const event = await client.query<{ readonly id: string }>("INSERT INTO events (game_app_id,host_member_id,recruitment_status,phase,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes) VALUES (991,$1,'closed','availability','week','2099-01-01T00:00:00Z','2099-01-08T00:00:00Z',1,1,60) RETURNING id", [memberId])
    const participation = await client.query<{ readonly id: string }>('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2) RETURNING id', [event.rows[0]!.id, memberId])
    const round = await client.query<{ readonly id: string }>("INSERT INTO availability_rounds (event_id,deadline_at,created_at) VALUES ($1,'2099-01-02T00:00:00Z','2098-01-01T00:00:00Z') RETURNING id", [event.rows[0]!.id])
    await client.query('UPDATE events SET current_round_id=$2 WHERE id=$1', [event.rows[0]!.id, round.rows[0]!.id])
    await client.query("INSERT INTO discord_channel_status_settings (id,enabled,revision,guild_id,channel_id,public_origin,enabled_at) VALUES (1,true,1,'987654321098765432','876543210987654321','https://assemble.example','2098-01-01T00:00:00Z')")
    return { eventId: event.rows[0]!.id, participationId: participation.rows[0]!.id }
  })
}
function fake(input: { readonly create?: 'ok' | 'network' } = {}): { readonly client: DiscordChannelStatusClient; readonly created: unknown[]; readonly edited: unknown[] } {
  const created: unknown[] = []; const edited: unknown[] = []
  return { created, edited, client: {
    getChannel: async () => ({ ok: true, channel: { id: '876543210987654321', guildId: '987654321098765432', type: 0 } }),
    create: async (value) => { created.push(value); return input.create === 'network' ? { ok: false, failure: { code: 'network' as const } } : { ok: true, messageId: '765432109876543210' } },
    edit: async (value) => { edited.push(value); return { ok: true, messageId: value.messageId } },
  } }
}
beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
beforeEach(async () => {
  await reset()
  await pool.query("UPDATE guild_workspaces SET guild_id='987654321098765432',channel_id='876543210987654321' WHERE id=1")
})
afterAll(async () => { await pool.end() })

describe('Discord channel status worker', () => {
  it('creates one tagged status board then silently patches only after a submission', async () => {
    const second = await fixture(); const remote = fake(); const client = await pool.connect()
    try {
      await expect(runDiscordChannelStatusBatch({ client, discord: remote.client })).resolves.toBe(1)
      expect(remote.created).toHaveLength(1)
      expect(remote.created[0]).toMatchObject({ message: { embeds: [{ title: 'Visible game', author: { name: '방장 · fixture' }, image: expect.anything() }], content: expect.stringContaining('<@123456789012345678>') } })
      expect(JSON.stringify(remote.created[0])).toContain('allowed_mentions')
      expect(JSON.stringify(remote.created[0])).toContain('8,000원 · 50% 할인 (정가 16,000원)')
      expect(JSON.stringify(remote.created[0])).toContain('https://store.steampowered.com/app/991/?cc=kr')
      await client.query('INSERT INTO availability_responses (round_id,participation_id,submitted_at) SELECT current_round_id,$2,now() FROM events WHERE id=$1', [second.eventId, second.participationId])
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now() WHERE event_id=$1', [second.eventId])
      await expect(runDiscordChannelStatusBatch({ client, discord: remote.client })).resolves.toBe(1)
      expect(remote.edited).toHaveLength(1)
      expect(JSON.stringify(remote.edited[0])).toContain('"parse":[]')
      expect(JSON.stringify(remote.edited[0])).not.toContain('"users"')
    } finally { client.release() }
  })

  it('does not automatically retry a create whose network outcome is unknown', async () => {
    await fixture(); const remote = fake({ create: 'network' }); const client = await pool.connect()
    try {
      await expect(runDiscordChannelStatusBatch({ client, discord: remote.client })).resolves.toBe(1)
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now()')
      await expect(runDiscordChannelStatusBatch({ client, discord: remote.client })).resolves.toBe(0)
      expect(remote.created).toHaveLength(1)
      const state = await client.query<{ readonly state: string; readonly code: string }>('SELECT sync_state AS state,error_code AS code FROM discord_channel_status_bindings')
      expect(state.rows[0]).toEqual({ state: 'needs_attention', code: 'create_outcome_unknown' })
    } finally { client.release() }
  })
})
