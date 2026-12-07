import { createHash, createHmac } from 'node:crypto'
import type { PoolClient } from 'pg'
import { invitationOrigin } from './workspace-setup.server.js'

export const selfJoinCommandName = '어셈블'
export const selfJoinSubcommand = '가입'

type JoinRequest = {
  id: string; applicationId: string; subject: string; guildId?: string; channelId?: string; payload: unknown
}

export async function selfJoinResponse(client: PoolClient, request: JoinRequest, workspaceId: number, createdAt: Date, key: string) {
  const options = request.payload
  if (!Array.isArray(options) || options.length !== 1 || options[0]?.type !== 1 || options[0].name !== selfJoinSubcommand
    || (options[0].options !== undefined && (!Array.isArray(options[0].options) || options[0].options.length))
    || !/^\d{1,20}$/.test(request.subject)) return undefined

  const { rows } = await client.query<{ status: string }>(
    'SELECT status FROM members WHERE workspace_id=$1 AND discord_subject=$2 FOR SHARE', [workspaceId, request.subject])
  const member = rows[0]
  if (member && member.status !== 'active') return { content: '비활성 회원입니다. 서버 운영자에게 문의하십시오.' }

  const origin = invitationOrigin()
  let url = new URL('/', origin).href
  if (!member) {
    const scope = JSON.stringify(['assemble:self-join:v1',request.applicationId,request.id,workspaceId,request.guildId,request.channelId,request.subject])
    const token = createHmac('sha256', Buffer.from(key,'base64')).update(scope).digest('base64url')
    const hash = createHash('sha256').update(token).digest('hex')
    const expiresAt = new Date(createdAt.getTime() + 10 * 60_000)
    await client.query(`INSERT INTO invitations(workspace_id,self_join_subject,token_hash,expires_at) VALUES ($1,$2,$3,$4)
      ON CONFLICT (token_hash) DO NOTHING`, [workspaceId,request.subject,hash,expiresAt])
    const usable = await client.query(`SELECT 1 FROM invitations WHERE workspace_id=$1 AND self_join_subject=$2 AND token_hash=$3
      AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now() FOR SHARE`, [workspaceId,request.subject,hash])
    if (!usable.rowCount) return { content: '사용할 수 없는 가입 링크입니다. /어셈블 가입을 다시 실행하십시오.' }
    url = new URL('/invite/' + token, origin).href
  }
  return {
    content: member ? '이미 이 서버의 어셈블 회원입니다.' : '10분 안에 아래 버튼을 눌러 지금 사용 중인 Discord 계정으로 로그인하십시오.',
    components: [{ type: 1, components: [{ type: 2, style: 5, label: member ? '어셈블 열기' : '어셈블 가입하기', url }] }],
  }
}
