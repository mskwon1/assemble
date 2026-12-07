import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { handleDiscordInteraction, runDiscordInteractionBatch } from '../src/modules/discord/interactions.server.js'
import { beginEnrollment, assertEnrollmentIntent, verifyEnrollmentGuild } from '../src/modules/identity/service.js'
import { setupCommandName } from '../src/modules/discord/workspace-setup.server.js'

const keys = generateKeyPairSync('ed25519')
const config = { applicationId: 'multi-guild-fixture', publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), encryptionKey: randomBytes(32).toString('base64') }
const db = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'test' }) })
const guilds = ['300000000000000001','300000000000000002'] as const
const channels = ['400000000000000001','400000000000000002','400000000000000003'] as const
const subject = '500000000000000001'
let sequence = 0
function interactionId(): string { return (((BigInt(Date.now())-1420070400000n)<<22n) + BigInt(++sequence)).toString() }

function setup(guild = String(guilds[0]), channel = String(channels[0]), owner = subject) {
  return {
    id: interactionId(), application_id: config.applicationId, type: 2, token: 'fixture', guild_id: guild, channel_id: channel,
    member: { user: { id: owner }, permissions: '32' }, app_permissions: '19456',
    data: { name: setupCommandName, options: [{ type: 7, name: '채널', value: channel }], resolved: { channels: { [channel]: { id:channel,type:0 } } } },
  }
}

async function receive(body: object) {
  const raw = JSON.stringify(body)
  const timestamp = String(Math.floor(Date.now()/1000))
  const request = new Request('https://fixture.invalid/api/discord/interactions', { method:'POST', body: raw, headers: {
    'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': sign(null,Buffer.from(timestamp + raw),keys.privateKey).toString('hex'),
  } })
  return handleDiscordInteraction({ request, configuration: config, allowedCommands: new Set(['fixture']), componentPurposes: new Set(['fixture']),
    autocompleteRegistry: new Map([['fixture',async ({actorMemberId}) => [{name:'actor',value:actorMemberId}]]]),
  })
}

async function clearFixtures() {
  await db.query('DELETE FROM discord_workspace_setup_receipts WHERE application_id=$1',[config.applicationId])
  await db.query('DELETE FROM discord_interaction_inbox WHERE application_id=$1',[config.applicationId])
  await db.query("DELETE FROM discord_interaction_action_bindings WHERE action_key='multi-guild-dm'")
  await db.query('DELETE FROM invitations WHERE workspace_id IN (SELECT id FROM guild_workspaces WHERE guild_id = ANY($1))',[guilds])
  await db.query("DELETE FROM members WHERE auth_user_id='multi-guild-account'")
  await db.query(`DELETE FROM "user" WHERE id='multi-guild-account'`)
  await db.query('DELETE FROM discord_channel_status_settings WHERE id IN (SELECT id FROM guild_workspaces WHERE guild_id = ANY($1))',[guilds])
  await db.query('DELETE FROM guild_workspaces WHERE guild_id = ANY($1)',[guilds])
}

beforeAll(async () => { process.env.DATABASE_URL = databaseUrlFromEnvironment({purpose:'test'}); await migrateDatabase({purpose:'test'}) })
beforeEach(async () => { await clearFixtures(); vi.stubEnv('DISCORD_WORKSPACE_REGISTRATION_ENABLED','true'); vi.stubEnv('BETTER_AUTH_URL','https://fixture.invalid') })
afterEach(async () => { vi.unstubAllEnvs(); await clearFixtures() })
afterAll(() => db.end())

describe('Discord workspace setup and routing', () => {
  it('issues an ephemeral account-bound join button in the configured channel only', async () => {
    await receive(setup())
    const workspace = (await db.query('SELECT id FROM guild_workspaces WHERE guild_id=$1',[guilds[0]])).rows[0].id
    const outsider = '500000000000000009'
    const request = { ...setup(guilds[0], channels[0], outsider), data: {name:'어셈블',options:[{type:1,name:'가입'}]} }
    for (const other of [{ ...request, channel_id:channels[1] }, { ...request, guild_id:guilds[1] }, { ...request, guild_id:undefined }]) {
      const result = (await (await receive(other)).json()).data
      expect(result.flags).toBe(64)
      expect(result.components).toBeUndefined()
    }
    expect((await receive({ ...request, data:{name:'어셈블',options:[]} })).status).toBe(400)
    const [first, retry] = await Promise.all([receive(request), receive(request)])
    const data = (await first.json()).data
    expect((await retry.json()).data).toEqual(data)
    expect(data).toMatchObject({flags:64,allowed_mentions:{parse:[]},components:[{components:[{style:5,label:'어셈블 가입하기'}]}]})
    const link = new URL(data.components[0].components[0].url)
    expect(link.origin).toBe('https://fixture.invalid')
    const intent = await beginEnrollment(link.pathname.split('/').pop()!)
    expect(intent.selfJoin).toBe(true)
    await expect(assertEnrollmentIntent(intent.intentId, subject)).rejects.toThrow()
    await expect(verifyEnrollmentGuild(intent.intentId, outsider, async () => null)).rejects.toThrow('Discord server membership')
    const rows = await db.query('SELECT workspace_id,admin_subject,expires_at,id FROM invitations WHERE self_join_subject=$1',[outsider])
    expect(rows.rows).toHaveLength(1)
    expect(rows.rows[0]).toMatchObject({workspace_id:workspace,admin_subject:null})
    expect(rows.rows[0].expires_at.getTime()-Date.now()).toBeLessThanOrEqual(600_000)
    await db.query('UPDATE invitations SET revoked_at=now() WHERE id=$1',[rows.rows[0].id])
    expect((await (await receive(request)).json()).data.components).toBeUndefined()
    await expect(assertEnrollmentIntent(intent.intentId, outsider)).rejects.toThrow()
    expect((await db.query('SELECT 1 FROM invitations WHERE self_join_subject=$1',[outsider])).rowCount).toBe(1)
    await db.query(`INSERT INTO "user"(id,name,email) VALUES ('multi-guild-account','친구','friend@fixture.invalid')`)
    await db.query(`INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status) VALUES ($1,'multi-guild-account',$2,'친구','active')`,[workspace,outsider])
    expect((await (await receive(request)).json()).data.content).toContain('이미 이 서버')
    await db.query("UPDATE members SET status='inactive' WHERE workspace_id=$1 AND discord_subject=$2",[workspace,outsider])
    const inactive = (await (await receive(request)).json()).data
    expect(inactive.content).toContain('비활성')
    expect(inactive.components).toBeUndefined()
  })

  it('checks server management, bot permissions and the current text channel for setup', async () => {
    const managers = setup()
    managers.member.permissions = '0'
    const bot = setup()
    bot.app_permissions = '3072'
    const otherChannel = setup()
    otherChannel.data.options[0]!.value = channels[1]
    const thread = setup()
    thread.data.resolved.channels[channels[0]]!.type = 11
    for (const request of [managers,bot,otherChannel,thread]) {
      const response = await receive(request)
      expect(await response.json()).toMatchObject({ type:4,data:{ flags:64,content:expect.not.stringContaining('/invite/') } })
    }
    vi.stubEnv('DISCORD_WORKSPACE_REGISTRATION_ENABLED','false')
    expect((await (await receive(setup())).json()).data.content).toContain('닫혀')
    expect((await db.query('SELECT 1 FROM guild_workspaces WHERE guild_id=$1',[guilds[0]])).rowCount).toBe(0)
  })

  it('keeps the first admin subject stable across concurrent setup and recovers a lost invitation response', async () => {
    const requests = [setup(),setup(guilds[0],channels[0],'500000000000000002')]
    const results = await Promise.all(requests.map(async request => (await (await receive(request)).json()).data.content as string))
    const ownerIndex = results.findIndex(result => result.includes('/invite/'))
    expect(results.filter(result => result.includes('/invite/'))).toHaveLength(1)
    const first = requests[ownerIndex]!
    const owner = first.member.user.id
    expect((await (await receive(first)).json()).data.content).toContain('이미 처리')
    const changed = { ...first, channel_id:channels[2], data:setup(guilds[0],channels[2],owner).data }
    expect((await receive(changed)).status).toBe(409)
    expect((await (await receive(setup(guilds[0],channels[0],owner))).json()).data.content).toContain('/invite/')
    const invites = await db.query(`SELECT i.admin_subject,i.revoked_at IS NOT NULL AS revoked FROM invitations i
      JOIN guild_workspaces w ON w.id=i.workspace_id WHERE w.guild_id=$1 ORDER BY i.created_at`,[guilds[0]])
    expect(invites.rows).toEqual([{admin_subject:owner,revoked:true},{admin_subject:owner,revoked:false}])
    expect((await db.query('SELECT setup_subject,name,channel_id FROM guild_workspaces WHERE guild_id=$1',[guilds[0]])).rows[0]).toEqual({setup_subject:owner,name:guilds[0],channel_id:channels[0]})
    expect((await db.query('SELECT 1 FROM discord_interaction_inbox WHERE application_id=$1',[config.applicationId])).rowCount).toBe(0)
  })

  it('resolves a shared account by the signed guild and by the original DM binding, and fences a channel move', async () => {
    const members: string[] = []
    await db.query(`INSERT INTO "user" (id,name,email) VALUES ('multi-guild-account','Alex','multi-guild@fixture.invalid')`)
    for (const [i,guild] of guilds.entries()) {
      const workspace = (await db.query('INSERT INTO guild_workspaces(guild_id,channel_id,name,setup_subject) VALUES($1,$2,$3,$4) RETURNING id',[guild,channels[i],'서버 '+(i+1),subject])).rows[0]!
      const member = (await db.query("INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status,role) VALUES ($1,'multi-guild-account',$2,'Alex','active',$3) RETURNING id",[workspace.id,subject,i===0?'admin':'member'])).rows[0]!
      members.push(member.id)
    }
    const command = (guild: string, channel: string, type=2) => ({ id:interactionId(),type,application_id:config.applicationId,token:'fixture',guild_id:guild,channel_id:channel,member:{user:{id:subject}},data:{name:'fixture'} })
    expect((await receive(command(guilds[0],channels[1]))).status).toBe(403)
    for (const [i,guild] of guilds.entries()) {
      const response = await receive(command(guild,channels[i]!,4))
      expect((await response.json()).data.choices).toEqual([{name:'actor',value:members[i]}])
      expect((await (await receive(command(guild,channels[i]!))).json()).type).toBe(5)
    }
    const move = () => receive(setup(guilds[0],channels[2]))
    expect((await (await move()).json()).data.content).toContain('작업이 끝난 뒤')
    await db.query("INSERT INTO discord_interaction_action_bindings(member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,activated_at,expires_at) VALUES($1,'multi-guild-dm','{}','original','fixture','dm_component','private',now(),now()+interval '1 hour')",[members[1]])
    const dm = {id:interactionId(),application_id:config.applicationId,type:3,token:'fixture',channel_id:'private',user:{id:subject},message:{id:'original'},data:{custom_id:'multi-guild-dm'}}
    expect((await receive({...dm,channel_id:'wrong'})).status).toBe(403)
    expect((await receive({...dm,channel_id:undefined})).status).toBe(403)
    expect((await receive(dm)).status).toBe(200)
    const actors: string[] = []
    const messages: string[] = []
    await runDiscordInteractionBatch({configuration:config,limit:10,
      registry:new Map([['fixture',async ({actorMemberId}) => { actors.push(actorMemberId); return {version:1,content:'accepted'} }]]),
      webhook:{editOriginal:async ({content}) => { messages.push(content); return {ok:true,messageId:'123456789012345678'} }},
    })
    expect(actors.sort()).toEqual([members[0],members[1],members[1]].sort())
    expect(messages).toContain('accepted\n서버 · 서버 2')
    await db.query('INSERT INTO discord_channel_status_settings (id,enabled,guild_id,channel_id) SELECT id,true,guild_id,channel_id FROM guild_workspaces WHERE guild_id = ANY($1)',[guilds])
    expect((await (await move()).json()).data.content).toContain('현황 공유를 끄고')
    await db.query('UPDATE discord_channel_status_settings SET enabled=false WHERE guild_id=$1',[guilds[0]])
    expect((await (await move()).json()).data.content).toContain('설정했습니다')
    expect((await receive(command(guilds[0],channels[0]))).status).toBe(403)
    expect((await receive(command(guilds[0],channels[2]))).status).toBe(200)
    expect((await receive(command(guilds[1],channels[1]))).status).toBe(200)
    expect((await db.query('SELECT role FROM members WHERE id=$1',[members[1]])).rows[0]?.role).toBe('member')
    expect((await (await receive(setup(guilds[0],channels[2],'another-manager'))).json()).data.content).not.toContain('/invite/')
    expect((await (await receive(setup(guilds[1],channels[1]))).json()).data.content).toContain('웹 관리자 권한')
    expect((await db.query('SELECT role FROM members WHERE id=$1',[members[1]])).rows[0]?.role).toBe('admin')
  })
})
