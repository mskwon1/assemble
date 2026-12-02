import type { PoolClient } from 'pg'
import { afterEach, expect, it, vi } from 'vitest'
import { TransportItemType, type TransportItem } from '@grafana/faro-web-sdk'
import { sanitizeException } from '../src/observability/browser.js'
import { discordOutcome, transaction } from '../src/observability/discord.server.js'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('sends only exception classes and released asset positions', () => {
  const release = 'a'.repeat(40)
  const secret = 'private-canary'
  const assets = new Set(['/assets/app-digest.js'])
  const incoming: TransportItem = {
    type: TransportItemType.EXCEPTION,
    meta: { user: { id: secret }, page: { url: 'https://assemble.mskwon.in/?code=' + secret } },
    payload: { timestamp: '', value: secret, type: secret, context: { state: secret }, stacktrace: { frames: [
      { filename: 'https://assemble.mskwon.in/assets/app-digest.js?code=' + secret, function: secret, lineno: 2 },
      { filename: 'https://assemble.mskwon.in/invite/' + secret, function: secret },
      { filename: 'https://assemble.mskwon.in/assets/' + secret + '.js', function: secret },
      { filename: 'https://external.test/assets/app-digest.js', function: secret },
    ] } },
  }
  const clean = sanitizeException(incoming, assets, release, 'ephemeral')
  expect(clean?.meta.sdk).toMatchObject({ name: 'faro-web', version: expect.stringMatching(/^\d+\./) })
  expect(clean?.meta.session).toEqual({ id: 'ephemeral' })
  expect(clean?.payload).toMatchObject({ value: 'Error', stacktrace: { frames: [{ filename: 'https://assemble.mskwon.in/assets/app-digest.js', function: '?', lineno: 2 }] } })
  expect(JSON.stringify(clean)).not.toContain(secret)
  expect(sanitizeException({ ...incoming, type: TransportItemType.LOG }, assets, release, 'ephemeral')).toBeNull()
})

it('discards rolled back Discord updates and records committed outcomes exactly once', async () => {
  const client = { query: vi.fn(async () => ({})) } as unknown as PoolClient
  vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'assemble-worker')
  const output = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  await expect(transaction(client, async () => {
    discordOutcome(client, 'scheduled_event', 'attention', 'unauthorized')
    throw new Error('rollback')
  })).rejects.toThrow('rollback')
  expect(output).not.toHaveBeenCalled()
  await transaction(client, async () => {
    discordOutcome(client, 'dm', 'recipient_unavailable', 'private-canary')
    expect(output).not.toHaveBeenCalled()
  })
  expect(output).toHaveBeenCalledTimes(1)
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ outcome: 'recipient_unavailable', cause: 'other' })
})
