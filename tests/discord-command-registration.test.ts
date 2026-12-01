import { describe, expect, it } from 'vitest'
import { applyCommandRegistration, managedCommand, previewCommandRegistration, retireLegacyCommand, setupCommand } from '../src/cli/discord-commands.js'

const configuration = { applicationId: 'app-id', botToken: 'token' }
const endpoint = 'https://discord.com/api/v10/applications/app-id/commands'
const existing = { id: 'managed-id', name: '약속', type: 1, application_id: 'app-id' }
const other = { ...existing, name: '다른명령', id: 'other-id' }

describe('Discord command registration', () => {
  it('only reads the global registry when previewing both guild-install commands', async () => {
    const calls: string[] = []
    const fetcher: typeof fetch = async (url, init) => {
      calls.push((init?.method ?? 'GET') + ' ' + url)
      return Response.json([existing,other])
    }
    expect(await previewCommandRegistration({ configuration, fetcher })).toEqual([{ name: '약속', id: 'managed-id' }, { name: '어셈블설정', id: undefined }])
    expect(calls).toEqual(['GET ' + endpoint])
    for (const command of [managedCommand,setupCommand]) expect(command).toMatchObject({ integration_types: [0], contexts: [0] })
    expect(setupCommand).toMatchObject({ default_member_permissions: '32', options: [{ type: 7, name: '채널', required: true, channel_types: [0] }] })
  })

  it.each(['하면하지설정', '팟모집설정'])('renames /%s in place and reuses its ID on retry', async (previousName) => {
    let registeredName = previousName
    const fetcher: typeof fetch = async (url, init) => {
      if (!init?.method) return Response.json([existing, { ...existing, id: 'setup-id', name: registeredName }])
      if (String(url) !== endpoint + '/managed-id') {
        expect([init.method, String(url)]).toEqual(['PATCH', endpoint + '/setup-id'])
        registeredName = JSON.parse(String(init.body)).name
      }
      return Response.json({})
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const plan = await applyCommandRegistration({ configuration, fetcher })
      expect(plan).toContainEqual({ name: '어셈블설정', id: 'setup-id' })
      expect(registeredName).toBe('어셈블설정')
    }
  })

  it.each([
    ['하면하지설정', '어셈블설정'],
    ['팟모집설정', '어셈블설정'],
    ['하면하지설정', '팟모집설정'],
  ])('stops before writing if /%s and /%s both exist', async (first, second) => {
    const fetcher: typeof fetch = async (_url, init) => {
      expect(init?.method).toBeUndefined()
      return Response.json([existing, { ...other, id: 'first', name: first }, { ...other, id: 'second', name: second }])
    }
    await expect(applyCommandRegistration({ configuration, fetcher })).rejects.toThrow('Multiple setup command names exist')
  })

  it('repairs a partial global registration on retry without touching unrelated commands', async () => {
    const writes: [string,string,string][] = []
    let failed = false
    const fetcher: typeof fetch = async (url, init) => {
      if (!init?.method) return Response.json([existing,other])
      const body = JSON.parse(String(init.body)) as { name: string; type?: number }
      expect(body.type).toBe(init.method === 'PATCH' ? undefined : 1)
      writes.push([init.method, String(url), body.name])
      if (body.name === setupCommand.name && !failed) { failed = true; return new Response(null,{status:503}) }
      return Response.json({ id: 'ok' })
    }
    await expect(applyCommandRegistration({ configuration,fetcher })).rejects.toThrow(setupCommand.name)
    await applyCommandRegistration({ configuration,fetcher })
    const expected = [['PATCH',endpoint+'/managed-id','약속'],['POST',endpoint,'어셈블설정']]
    expect(writes).toEqual([...expected,...expected])
  })

  it('retires only the matching legacy guild command after both global commands have been verified', async () => {
    const guildId = 'guild-id'
    const calls: string[] = []
    const legacyEndpoint = endpoint.replace('/commands','/guilds/guild-id/commands')
    const fetcher: typeof fetch = async (url, init) => {
      calls.push((init?.method ?? 'GET') + ' ' + url)
      if (init?.method === 'DELETE') return new Response(null, { status: 204 })
      return Response.json(String(url) === endpoint ? [existing,{...existing, id:'setup',name:setupCommand.name}] : [other,{...existing,id:'foreign',application_id:'elsewhere'},existing])
    }
    await expect(retireLegacyCommand({ configuration,fetcher,guildId,globalAvailabilityConfirmed:false })).rejects.toThrow()
    expect(calls).toEqual([])
    await expect(retireLegacyCommand({ configuration,fetcher,guildId,globalAvailabilityConfirmed:true })).resolves.toBe(true)
    expect(calls).toEqual(['GET '+endpoint,'GET '+legacyEndpoint,'DELETE '+legacyEndpoint+'/managed-id'])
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
