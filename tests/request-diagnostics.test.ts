import { channel } from 'node:diagnostics_channel'
import { afterEach, expect, it, vi } from 'vitest'
import { observeWeb } from '../infra/runtime/request-log.js'
import { EventError } from '../src/modules/events/internal/command.server.js'
import { causeOf } from '../src/observability/failure.server.js'
import { recordJoinFailure } from '../src/observability/join.server.js'
import { identifyFunction, recordRejection, recordRequestCause } from '../src/observability/request.server.js'

afterEach(() => vi.restoreAllMocks())
const secret = 'fixture-user-token'
const event = { rawPath: '/_serverFn/' + secret, requestContext: { requestId: 'test-request-id' } }
const ok = { statusCode: 200, body: '{"ok":false}' }

it('records only verified login rejection codes on redirects and keeps system failures distinct', async () => {
  const log = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  const callback = { rawPath: '/api/auth/callback/discord' }
  const redirect = { statusCode: 302, headers: { location: '/login?error=' + secret } }
  await observeWeb(callback, async () => redirect)
  expect(log).not.toHaveBeenCalled()
  await observeWeb(callback, async () => { recordRejection('auth_signup_required'); return redirect })
  await observeWeb(callback, async () => { recordRequestCause(new Error('Discord membership lookup failed.')); return redirect })
  await observeWeb(callback, async () => { recordRejection('auth_inactive_member'); return { statusCode: 503 } })
  expect(log.mock.calls.map(([line]) => JSON.parse(String(line)))).toMatchObject([
    { category: 'rejection', status: 302, cause: 'auth_signup_required' },
    { category: 'system', status: 302, cause: 'auth_discord_lookup_failed' },
    { category: 'system', status: 503, cause: 'server_response' },
  ])
  expect(JSON.stringify(log.mock.calls)).not.toContain(secret)
})

it.each([
  [new EventError('Event is closed.'), 'rejection', 'join_closed'],
  [new EventError('Event is full.'), 'rejection', 'join_full'],
  [new EventError('Recruitment invitation required.'), 'rejection', 'join_invitation_required'],
  [new EventError('Event is unavailable.'), 'rejection', 'join_unavailable'],
  [new EventError('An active member is required.'), 'rejection', 'join_inactive_member'],
  [new EventError('Command ID was reused with different input.'), 'rejection', 'join_command_conflict'],
  [Object.assign(new Error(secret), { code: '23505', constraint: 'event_participations_current_member_unique' }), 'rejection', 'join_already_participating'],
  [Object.assign(new Error(secret), { code: '23505', constraint: secret }), 'system', 'db_unique'],
  [new Error('Event is closed.'), 'system', 'unclassified'],
  [new TypeError(secret, { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }), 'system', 'connect_timeout'],
] as const)('classifies a join failure as %s without changing the reply', async (error, category, cause) => {
  const log = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  const result = await observeWeb(event, async () => {
    identifyFunction('joinRecruitmentEvent')
    recordJoinFailure(error)
    return ok
  })
  expect(result).toBe(ok)
  expect(log).toHaveBeenCalledTimes(1)
  const line = String(log.mock.calls[0]![0])
  expect(line).not.toContain(secret)
  expect(JSON.parse(line)).toMatchObject({ event: 'api_error', operation: 'joinRecruitmentEvent', status: 200, category, cause })
})

it('preserves a more specific cause across interleaved requests, errors and late 503s', async () => {
  const log = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  await Promise.all([
    observeWeb(event, async () => {
      recordRequestCause(new Error(secret))
      await Promise.resolve()
      recordRequestCause(new TypeError(secret, { cause: { code: '23514' } }))
      recordRequestCause(new Error(secret))
      return { statusCode: 500 }
    }),
    observeWeb({ rawPath: '/api/discord/interactions' }, async () => {
      recordRejection('discord_autocomplete_member')
      return { statusCode: 503 }
    }),
    observeWeb(event, async () => {
      channel('assemble.request-diagnostic').publish({ rejection: secret })
      return ok
    }),
  ])
  expect(log).toHaveBeenCalledTimes(2)
  expect(log.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual(expect.arrayContaining([
    expect.objectContaining({ category: 'system', status: 500, cause: 'db_check', operation: 'server_function' }),
    expect.objectContaining({ category: 'system', status: 503, cause: 'server_response', operation: '/api/discord/interactions' }),
  ]))
})

it('sanitizes framework errors and contains malformed causes and output failures', async () => {
  const cyclic = { cause: {} }
  cyclic.cause = cyclic
  expect(causeOf(cyclic)).toBe('unclassified')
  expect(causeOf({ get code() { throw new Error(secret) } })).toBe('unclassified')
  const log = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  await expect(observeWeb(event, async () => { throw new Error('Server function info not found for ' + secret) }))
    .rejects.toThrow(/^Web invocation failed$/)
  expect(JSON.parse(String(log.mock.calls[0]![0]))).toMatchObject({ category: 'system', cause: 'server_function_unknown' })
  expect(String(log.mock.calls[0]![0])).not.toContain(secret)
  log.mockImplementation(() => { throw new Error(secret) })
  await expect(observeWeb(event, async () => { recordRequestCause({ code: secret }); return ok })).resolves.toBe(ok)
  await expect(observeWeb(event, async () => { throw new Error(secret) })).rejects.toThrow(/^Web invocation failed$/)
})
