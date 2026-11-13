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

  it('declares Steam autocomplete as a required string option before optional inputs', () => {
    const create = managedCommand.options.find((option) => option.name === '만들기')!
    const game = create.options.find((option) => option.name === '게임')!
    expect(game).toMatchObject({ type: 3, required: true, autocomplete: true })
    expect(create.options.slice(0, 5).every((option) => option.required === true)).toBe(true)
  })
})
