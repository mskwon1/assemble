import { createHash, randomBytes } from 'node:crypto'
import type { PoolClient } from 'pg'

export const setupCommandName = '어셈블설정'
const setupCommandNames = new Set([setupCommandName, '팟모집설정', '하면하지설정'])
export function isSetupCommandName(name: string | undefined): boolean {
  return name !== undefined && setupCommandNames.has(name)
}
export const setupChannelOptionName = '채널'

type SetupRequest = {
  readonly id: string
  readonly applicationId: string
  readonly subject: string
  readonly guildId?: string
  readonly channelId?: string
  readonly payload: unknown
  readonly memberPermissions?: unknown
  readonly appPermissions?: unknown
  readonly resolvedChannels?: unknown
  readonly guildName?: string
}

function hasPermissions(raw: unknown, mask: bigint): boolean {
  if (typeof raw !== 'string' || !/^\d{1,20}$/.test(raw)) return false
  const bits = BigInt(raw)
  return (bits & 8n) !== 0n || (bits & mask) === mask
}

function selectedTextChannel(input: SetupRequest): boolean {
  if (!Array.isArray(input.payload) || input.payload.length !== 1 || !input.channelId) return false
  const option = input.payload[0]
  if (option?.type !== 7 || option.name !== setupChannelOptionName || option.value !== input.channelId) return false
  if (!input.resolvedChannels || typeof input.resolvedChannels !== 'object') return false
  const channel = (input.resolvedChannels as Record<string, { id?: unknown; type?: unknown; guild_id?: unknown } | undefined>)[input.channelId]
  return channel?.type === 0 && channel.id === input.channelId && (channel.guild_id === undefined || channel.guild_id === input.guildId)
}

function invitationOrigin(): string {
  const origin = new URL(process.env.BETTER_AUTH_URL ?? '')
  if (origin.username || origin.password || (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(origin.hostname)))) throw new Error('Web origin is unavailable.')
  return origin.origin
}

type Workspace = { id: number; channel_id: string; setup_subject: string | null }

async function canMoveChannel(client: PoolClient, guildId: string, workspace: Workspace): Promise<boolean> {
  const settings = await client.query<{ enabled: boolean }>('SELECT enabled FROM discord_channel_status_settings WHERE id=$1 FOR UPDATE', [workspace.id])
  if (settings.rows[0]?.enabled) return false
  const busy = await client.query(`SELECT 1 WHERE EXISTS (
    SELECT 1 FROM discord_channel_status_bindings b JOIN events e ON e.id=b.event_id
    WHERE e.workspace_id=$1 AND b.sync_state <> 'disabled'
  ) OR EXISTS (
    SELECT 1 FROM discord_interaction_inbox WHERE guild_id=$2 AND channel_id=$3
    AND state IN ('pending','leased','retry') AND (token_expires_at > now() OR lease_expires_at > now())
  )`, [workspace.id, guildId, workspace.channel_id])
  return !busy.rowCount
}

export async function configureWorkspace(client: PoolClient, input: SetupRequest, digest: string): Promise<{ content: string } | 'conflict'> {
  const { guildId, channelId, subject } = input
  if (!guildId || !channelId || !hasPermissions(input.memberPermissions, 32n)) return { content: '서버 관리 권한이 있는 회원만 서버 안에서 설정할 수 있습니다.' }
  if (!selectedTextChannel(input)) return { content: '운영할 일반 텍스트 채널에서 명령을 실행하고 같은 채널을 선택하십시오.' }
  if (!hasPermissions(input.appPermissions, 1024n | 2048n | 16384n)) return { content: '이 채널에서 봇에 채널 보기, 메시지 보내기, 링크 첨부 권한을 부여한 뒤 다시 실행하십시오.' }

  const receipt = await client.query(`INSERT INTO discord_workspace_setup_receipts (application_id,interaction_id,payload_digest)
    VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [input.applicationId,input.id,digest])
  if (!receipt.rowCount) {
    const saved = await client.query<{ payload_digest: string }>('SELECT payload_digest FROM discord_workspace_setup_receipts WHERE application_id=$1 AND interaction_id=$2', [input.applicationId,input.id])
    return saved.rows[0]?.payload_digest === digest ? { content: '이미 처리한 설정 요청입니다. 안내나 관리자 가입 링크가 필요하면 명령을 다시 실행하십시오.' } : 'conflict'
  }

  // Serialize the first install even before the workspace row exists.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 119))', [guildId])
  let workspace = (await client.query<Workspace>('SELECT id,channel_id,setup_subject FROM guild_workspaces WHERE guild_id=$1 FOR UPDATE', [guildId])).rows[0]
  if (!workspace) {
    if (process.env.DISCORD_WORKSPACE_REGISTRATION_ENABLED !== 'true') return { content: '현재 새 서버 등록이 닫혀 있습니다. 운영자에게 문의하십시오.' }
    const name = input.guildName?.trim().slice(0, 100) || guildId
    const inserted = await client.query<Workspace>('INSERT INTO guild_workspaces (guild_id,channel_id,name,setup_subject) VALUES ($1,$2,$3,$4) RETURNING id,channel_id,setup_subject', [guildId,channelId,name,subject])
    workspace = inserted.rows[0]!
  }
  const admin = await client.query("SELECT 1 FROM members WHERE workspace_id=$1 AND role='admin' AND status='active' LIMIT 1", [workspace.id])
  if (!admin.rowCount && workspace.setup_subject !== null && workspace.setup_subject !== subject) return { content: '먼저 설정한 서버 관리자가 최초 웹 관리자 가입을 완료해야 합니다.' }
  if (workspace.channel_id !== channelId) {
    if (!(await canMoveChannel(client, guildId, workspace))) return { content: '기존 채널의 현황 공유를 끄고 진행 중인 채널 작업이 끝난 뒤 다시 실행하십시오.' }
    await client.query('UPDATE guild_workspaces SET channel_id=$2 WHERE id=$1', [workspace.id,channelId])
  }
  const configured = '이 채널을 어셈블 운영 채널로 설정했습니다.'
  if (admin.rowCount) return { content: configured }

  if (workspace.setup_subject === null) await client.query('UPDATE guild_workspaces SET setup_subject=$2 WHERE id=$1', [workspace.id,subject])
  const existing = await client.query("UPDATE members SET role='admin' WHERE workspace_id=$1 AND discord_subject=$2 AND status='active' RETURNING id", [workspace.id,subject])
  await client.query('UPDATE invitations SET revoked_at=now() WHERE workspace_id=$1 AND admin_subject=$2 AND consumed_at IS NULL AND revoked_at IS NULL', [workspace.id,subject])
  if (existing.rowCount) return { content: configured + ' 이 서버의 웹 관리자 권한을 부여했습니다.' }
  const token = randomBytes(32).toString('base64url')
  const link = new URL('/invite/' + token, invitationOrigin()).toString()
  await client.query("INSERT INTO invitations (workspace_id,admin_subject,token_hash,expires_at) VALUES ($1,$2,$3,now()+interval '7 days')", [workspace.id,subject,createHash('sha256').update(token).digest('hex')])
  return { content: configured + '\n[내 Discord 계정으로 웹 관리자 가입](' + link + ')' }
}
