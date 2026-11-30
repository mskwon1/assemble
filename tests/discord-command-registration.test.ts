import { describe, expect, it } from 'vitest'
import { applyCommandRegistration, managedCommand, previewCommandRegistration, type CommandRegistrationConfig } from '../src/cli/discord-commands.js'

const configuration: CommandRegistrationConfig = { applicationId: 'app-id', guildId: 'guild-id', botToken: 'token' }

describe('Discord command registration', () => {
  it('only previews the managed root command without mutation', async () => {
    const calls: { readonly url: string; readonly method: string }[] = []
    const fetcher: typeof fetch = async (url, init) => { calls.push({ url: String(url), method: init?.method ?? 'GET' }); return Response.json([{ id: 'managed-id', name: '약속' }, { id: 'foreign-id', name: 'other' }]) }
    await expect(previewCommandRegistration({ configuration, fetcher })).resolves.toEqual({ mode: 'preview', create: false, updateId: 'managed-id' })
    expect(calls).toEqual([{ url: 'https://discord.com/api/v10/applications/app-id/guilds/guild-id/commands', method: 'GET' }])
  })

  it('patches only its existing command after explicit apply', async () => {
    const calls: { readonly url: string; readonly method: string; readonly body?: string }[] = []
    const fetcher: typeof fetch = async (url, init) => { calls.push({ url: String(url), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined }); return init?.method === 'PATCH' ? Response.json({ id: 'managed-id' }) : Response.json([{ id: 'managed-id', name: '약속' }, { id: 'foreign-id', name: 'other' }]) }
    await expect(applyCommandRegistration({ configuration, fetcher })).resolves.toEqual({ mode: 'applied', create: false, updateId: 'managed-id' })
    expect(calls).toHaveLength(2)
    expect(calls[1]).toMatchObject({ url: 'https://discord.com/api/v10/applications/app-id/guilds/guild-id/commands/managed-id', method: 'PATCH', body: JSON.stringify(managedCommand) })
  })

  it('declares required inputs before optional undecided period and description inputs', () => {
    expect(managedCommand.options).toContainEqual({ type: 1, name: '도움말', description: '명령어와 이용 가이드를 확인합니다.' })
    const create = managedCommand.options.find((option) => option.name === '만들기')!
    const game = create.options.find((option) => option.name === '게임')!
    expect(game).toMatchObject({ type: 3, required: true, autocomplete: true })
    const required = create.options.filter((option) => option.required === true)
    const optional = create.options.filter((option) => option.required === false)
    expect(create.options).toEqual([...required, ...optional])
    expect(create.options.find((option) => option.name === '기간')).toMatchObject({ required: false, choices: expect.arrayContaining([{ name: '일정 미정', value: 'undecided' }]) })
    expect(create.options.find((option) => option.name === '설명')).toMatchObject({ required: false, max_length: 500 })
  })
})
