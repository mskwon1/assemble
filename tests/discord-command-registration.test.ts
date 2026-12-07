import { describe, expect, it } from 'vitest'
import { applyCommandRegistration, joinCommand, managedCommand, previewCommandRegistration, retireLegacyCommand, setupCommand } from '../src/cli/discord-commands.js'

const configuration = { applicationId: 'app-id', botToken: 'token' }
const endpoint = 'https://discord.com/api/v10/applications/app-id/commands'
const existing = { id: 'managed-id', name: '약속', type: 1, application_id: 'app-id' }
const other = { ...existing, name: '다른명령', id: 'other-id' }

describe('Discord command registration', () => {
  it('only reads the global registry when previewing guild-install commands', async () => {
    const calls: string[] = []
    const fetcher: typeof fetch = async (url, init) => {
      calls.push((init?.method ?? 'GET') + ' ' + url)
      return Response.json([existing,other])
    }
    expect(await previewCommandRegistration({ configuration, fetcher })).toEqual([{ name: '약속', id: 'managed-id' }, { name: '어셈블설정', id: undefined }, { name: '어셈블', id: undefined }])
    expect(calls).toEqual(['GET ' + endpoint])
    for (const command of [managedCommand,setupCommand,joinCommand]) expect(command).toMatchObject({ integration_types: [0], contexts: [0] })
    expect(joinCommand).toMatchObject({ default_member_permissions: null, options: [{ type: 1, name: '가입' }] })
    expect(setupCommand).toMatchObject({ default_member_permissions: '32', options: [{ type: 7, name: '채널', required: true, channel_types: [0] }] })
  })

  it('keeps the registered setup command ID on retry', async () => {
    let registeredName: string = setupCommand.name
    const fetcher: typeof fetch = async (url, init) => {
      if (!init?.method) return Response.json([existing, { ...existing, id: 'setup-id', name: registeredName }, { ...existing, id: 'join-id', name: joinCommand.name }])
      if (String(url) === endpoint + '/join-id') expect(init.method).toBe('PATCH')
      else if (String(url) !== endpoint + '/managed-id') {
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
    expect(writes).toEqual([...expected,...expected,['POST',endpoint,'어셈블']])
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
    for (const name of ['최소인원', '최대인원']) {
      expect(create.options.find(option => option.name === name)).toMatchObject({ type: 4, required: true, min_value: 2 })
    }
    const required = create.options.filter((option) => option.required === true)
    const optional = create.options.filter((option) => option.required === false)
    expect(create.options).toEqual([...required, ...optional])
    expect(create.options.find((option) => option.name === '모집기간')).toMatchObject({ type: 3, required: false, autocomplete: true })
    expect(optional.map(option => option.name)).toEqual(['모집기간', '모집방식', '설명'])
    expect(create.options.find((option) => option.name === '설명')).toMatchObject({ required: false, max_length: 500 })
  })
})
