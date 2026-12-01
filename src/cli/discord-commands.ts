import { previousSetupCommandName, setupCommandName, setupChannelOptionName } from '../modules/discord/workspace-setup.server.js'
import { fileURLToPath } from 'node:url'

type Fetch = typeof fetch
const name = '약속'
export const managedCommand = { name, default_member_permissions: null, integration_types: [0], contexts: [0], description: '친구들과 게임 약속을 잡습니다.', type: 1, options: [{ type: 1, name: '도움말', description: '명령어와 이용 가이드를 확인합니다.' }, { type: 1, name: '목록', description: '모집 목록을 확인합니다.' }, { type: 1, name: '내일정', description: '내가 참가한 약속을 확인합니다.' }, { type: 1, name: '마감', description: '내가 마감할 수 있는 모집을 확인합니다.' }, { type: 1, name: '만들기', description: '새 게임 약속을 만듭니다.', options: [{ type: 3, name: '게임', description: 'Steam 게임', required: true, autocomplete: true }, { type: 4, name: '최소인원', description: '최소 참가 인원', required: true, min_value: 1 }, { type: 4, name: '최대인원', description: '최대 참가 인원', required: true, min_value: 1 }, { type: 4, name: '플레이시간', description: '30분 단위', required: true, min_value: 30 }, { type: 3, name: '기간', description: '미정, week 또는 month', required: false, choices: [{ name: '일정 미정', value: 'undecided' }, { name: '주', value: 'week' }, { name: '월', value: 'month' }] }, { type: 3, name: '기준일', description: '주 시작일 YYYY-MM-DD', required: false }, { type: 4, name: '연도', description: '월 모집 연도', required: false }, { type: 4, name: '월', description: '월 모집 월', required: false, min_value: 1, max_value: 12 }, { type: 3, name: '모집방식', description: '자유 모집 또는 초대 모집', required: false, choices: [{ name: '자유 모집', value: 'open' }, { name: '초대 모집', value: 'invite' }] }, { type: 3, name: '설명', description: '모집 설명 (최대 500자)', required: false, max_length: 500 }] }] } as const
export const setupCommand = {
  type: 1,
  name: setupCommandName,
  description: '이 서버에서 팟모집을 운영할 텍스트 채널을 설정합니다.',
  integration_types: [0],
  contexts: [0],
  default_member_permissions: '32',
  options: [{ type: 7, name: setupChannelOptionName, description: '현재 명령을 실행하는 일반 텍스트 채널', required: true, channel_types: [0] }],
} as const

export type CommandRegistrationConfig = { readonly applicationId: string; readonly botToken: string }
type ManagedCommand = typeof managedCommand | typeof setupCommand
type RemoteCommand = { id: string; name: string; type: number; application_id: string }
type Registration = { name: string; id?: string }
type Input = { readonly configuration: CommandRegistrationConfig; readonly fetcher?: Fetch }

function endpoint(config: CommandRegistrationConfig, guildId?: string): string {
  const scope = guildId ? '/guilds/' + encodeURIComponent(guildId) : ''
  return 'https://discord.com/api/v10/applications/' + encodeURIComponent(config.applicationId) + scope + '/commands'
}

async function listCommands(input: Input, guildId?: string): Promise<RemoteCommand[]> {
  const response = await (input.fetcher ?? fetch)(endpoint(input.configuration, guildId), { headers: { Authorization: 'Bot ' + input.configuration.botToken } })
  if (!response.ok) throw new Error('Discord command list is unavailable.')
  const body: unknown = await response.json()
  if (!Array.isArray(body)) throw new Error('Discord command list is invalid.')
  return body.filter((command): command is RemoteCommand => typeof command?.id === 'string' && command.type === 1 && command.application_id === input.configuration.applicationId)
}

const managed = [managedCommand, setupCommand] as const

export async function previewCommandRegistration(input: Input): Promise<Registration[]> {
  const current = await listCommands(input)
  const setup = current.find(row => row.name === setupCommandName)
  const previousSetup = current.find(row => row.name === previousSetupCommandName)
  if (setup && previousSetup) throw new Error('Both setup command names exist. Check their IDs before registration.')
  return [
    { name: managedCommand.name, id: current.find(row => row.name === managedCommand.name)?.id },
    { name: setupCommandName, id: (setup ?? previousSetup)?.id },
  ]
}

async function upsertCommand(input: Input, command: ManagedCommand, id?: string): Promise<void> {
  const path = endpoint(input.configuration) + (id ? '/' + encodeURIComponent(id) : '')
  const { type, ...editableFields } = command
  const response = await (input.fetcher ?? fetch)(path, {
    method: id ? 'PATCH' : 'POST',
    headers: { Authorization: 'Bot ' + input.configuration.botToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(id ? editableFields : { ...editableFields, type }),
  })
  if (!response.ok) throw new Error('Discord command registration failed for /' + command.name + '.')
}

export async function applyCommandRegistration(input: Input): Promise<Registration[]> {
  const plan = await previewCommandRegistration(input)
  for (const command of managed) await upsertCommand(input, command, plan.find(row => row.name === command.name)?.id)
  return plan
}

// The operator first confirms the global commands are actually offered in Discord.
export async function retireLegacyCommand(input: Input & { guildId: string; globalAvailabilityConfirmed: boolean }): Promise<boolean> {
  if (!input.globalAvailabilityConfirmed) throw new Error('Confirm both global commands are available in Discord before retiring the legacy command.')
  const global = await previewCommandRegistration(input)
  if (global.some(command => !command.id)) throw new Error('Both managed global commands must be registered.')
  const legacy = (await listCommands(input, input.guildId)).find(command => command.name === managedCommand.name)
  if (!legacy) return false
  const response = await (input.fetcher ?? fetch)(endpoint(input.configuration, input.guildId) + '/' + encodeURIComponent(legacy.id), {
    method: 'DELETE', headers: { Authorization: 'Bot ' + input.configuration.botToken },
  })
  if (!response.ok && response.status !== 404) throw new Error('Legacy command removal failed.')
  return true
}

async function main(): Promise<void> {
  const applicationId = process.env.DISCORD_APPLICATION_ID
  const botToken = process.env.DISCORD_BOT_TOKEN
  if (!applicationId || !botToken) throw new Error('DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN are required.')
  const configuration = { applicationId, botToken }
  const args = process.argv.slice(2)
  if (args.includes('--retire-legacy')) {
    const guildId = process.env.DISCORD_GUILD_ID
    if (!guildId || !args.includes('--apply')) throw new Error('Retiring the legacy guild command requires DISCORD_GUILD_ID and --apply.')
    const removed = await retireLegacyCommand({ configuration, guildId, globalAvailabilityConfirmed: args.includes('--confirmed-available') })
    process.stdout.write(removed ? 'Removed the legacy guild /약속.\n' : 'Legacy guild /약속 already retired.\n')
    return
  }
  const apply = args.includes('--apply')
  const plan = await (apply ? applyCommandRegistration : previewCommandRegistration)({ configuration })
  for (const row of plan) process.stdout.write((apply ? 'Registered ' : 'Would register ') + 'global /' + row.name + '\n')
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : 'Discord command registration failed.'}\n`); process.exitCode = 1 })
