import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { access, copyFile, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock as spy } from 'node:test'
import { pathToFileURL } from 'node:url'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const config = {
  DATABASE_URL: 'postgresql://fixture:fixture@127.0.0.1:1/fixture?sslmode=verify-full',
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'), DISCORD_CLIENT_ID: 'fixture',
  DISCORD_CLIENT_SECRET: 'fixture', DISCORD_BOT_TOKEN: 'fixture', DISCORD_GUILD_ID: 'fixture-guild',
  DISCORD_APPLICATION_ID: 'fixture-app', DISCORD_COMMAND_CHANNEL_ID: 'fixture-channel',
  DISCORD_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'),
  DISCORD_INTERACTION_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
}
let reads = 0
const mock = createServer(async (req, res) => {
  assert.equal(req.headers['x-amz-target'], 'AmazonSSM.GetParameter')
  let input = ''
  for await (const chunk of req) input += chunk
  assert.equal(JSON.parse(input).Name, '/fixture:7')
  reads++
  res.setHeader('Content-Type', 'application/x-amz-json-1.1')
  res.end(JSON.stringify({ Parameter: { Value: JSON.stringify(config) } }))
})
await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve))
try {
  const endpoint = 'http://127.0.0.1:' + mock.address().port
  Object.assign(process.env, {
    AWS_ACCESS_KEY_ID: 'fixture', AWS_SECRET_ACCESS_KEY: 'fixture', AWS_REGION: 'ap-northeast-2',
    AWS_EC2_METADATA_DISABLED: 'true', AWS_ENDPOINT_URL_SSM: endpoint, AWS_ENDPOINT_URL_SQS: endpoint,
    AWS_LAMBDA_FUNCTION_NAME: 'fixture-web',
    CONFIG_PARAMETER: '/fixture', CONFIG_VERSION: '7', BETTER_AUTH_URL: 'https://fixture.invalid', WAKE_QUEUE_URL: endpoint + '/000000000000/fixture',
  })
  delete process.env.AWS_PROFILE
  const web = await import('../.artifacts/aws/web/handler.mjs')
  const worker = await import('../.artifacts/aws/worker/handler.mjs')
  const context = { getRemainingTimeInMillis: () => 55_000 }
  function event(method, path) {
    return { version: '2.0', routeKey: '$default', rawPath: path, rawQueryString: '',
      headers: { host: 'gateway.invalid', 'x-forwarded-proto': 'https' }, isBase64Encoded: false,
      requestContext: { domainName: 'gateway.invalid', timeEpoch: Date.now(), stage: '$default',
        http: { method, path, protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'offline' } } }
  }

  // The first invocation uses a fresh package without the Nitro renderer or a cached SSM read.
  const isolated = await mkdtemp(join(tmpdir(), 'assemble-discord-'))
  const ping = event('POST', '/api/discord/interactions')
  const raw = ' \n' + JSON.stringify({ type: 1, application_id: config.DISCORD_APPLICATION_ID, id: '1', token: '한글 fixture' }) + '\n'
  const timestamp = String(Math.floor(Date.now() / 1000))
  Object.assign(ping.headers, { 'content-type': 'application/json', 'x-signature-timestamp': timestamp,
    'x-signature-ed25519': sign(null, Buffer.from(timestamp + raw), privateKey).toString('hex'),
    'X-Assemble-Ack-Deadline': '1' })
  ping.body = Buffer.from(raw).toString('base64')
  ping.isBase64Encoded = true
  try {
    for (const file of ['handler.mjs', 'discord.mjs']) await copyFile('.artifacts/aws/web/' + file, join(isolated, file))
    const cold = await import(pathToFileURL(join(isolated, 'handler.mjs')).href)
    const invoke = input => cold.handler({ ...input, requestContext: { ...input.requestContext, timeEpoch: Date.now() } }, context)
    const pong = await invoke(ping)
    assert.equal(pong.statusCode, 200)
    assert.match(pong.headers['content-type'], /application\/json/)
    assert.deepEqual(JSON.parse(pong.body), { type: 1 })
    assert.equal((await invoke({ ...ping, body: raw, isBase64Encoded: false })).statusCode, 200)
    assert.equal((await invoke({ ...ping, body: raw.trim(), isBase64Encoded: false })).statusCode, 401)
    const largeBody = Buffer.alloc(64 * 1024 + 1)
    assert.equal((await invoke({ ...ping, body: largeBody.toString('base64') })).statusCode, 413)
    assert.equal((await invoke({ ...ping, body: largeBody.toString(), isBase64Encoded: false })).statusCode, 413)
    assert.equal(reads, 1)
    for (const [method, path] of [['GET', ping.rawPath], ['POST', ping.rawPath + '/'], ['POST', '/api/discord/other']]) {
      await assert.rejects(invoke(event(method, path)), { code: 'ERR_MODULE_NOT_FOUND' })
    }
  } finally {
    await rm(isolated, { recursive: true, force: true })
  }

  const page = await web.handler(event('GET', '/login'), context)
  assert.equal(page.statusCode, 200)
  assert.match(page.body, /<!doctype html/i)
  assert.match(page.body, /<title>어셈블<\/title>/)
  assert.match(page.body, /<meta\b(?=[^>]*name="application-name")(?=[^>]*content="Assemble")[^>]*>/)
  const assets = [...page.body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)]
  assert.ok(assets.length)
  for (const [, asset] of assets) await access('.artifacts/aws/nitro/public' + asset)
  const logout = event('POST', '/api/auth/sign-out')
  logout.headers.origin = process.env.BETTER_AUTH_URL
  logout.headers['content-type'] = 'application/json'
  logout.body = '{}'
  const cleared = await web.handler(logout, context)
  assert.equal(cleared.statusCode, 200)
  assert.ok(cleared.cookies?.length >= 2, 'OAuth session cookie clearing must preserve multiple Set-Cookie headers')

  assert.equal(reads, 2, 'Each Lambda execution environment must cache its SSM configuration')

  // Exercise the packaged Nitro error path before server function middleware is reached.
  const unknown = event('GET', '/_serverFn/do-not-log-this-id')
  unknown.headers['x-tsr-serverfn'] = 'true'
  unknown.headers.origin = process.env.BETTER_AUTH_URL
  unknown.headers['sec-fetch-site'] = 'same-origin'
  const output = spy.method(process.stdout, 'write', () => true)
  const warnings = spy.method(process.stderr, 'write', () => true)
  try {
    assert.equal((await web.handler(unknown, context)).statusCode, 500)
    const lines = output.mock.calls.map(call => String(call.arguments[0]))
    assert.doesNotMatch([...lines, ...warnings.mock.calls.map(call => String(call.arguments[0]))].join(''), /do-not-log-this-id/)
    const reports = lines.filter(line => line.includes('"event":"api_error"')).map(line => JSON.parse(line))
    assert.equal(reports.length, 1)
    assert.equal(reports[0].operation, 'server_function')
    assert.equal(reports[0].cause, 'server_function_unknown')
  } finally { output.mock.restore(); warnings.mock.restore() }

  const wakeDelays = []
  const send = async (_signal, delaySeconds) => { wakeDelays.push(delaySeconds) }
  const mutation = event('POST', '/_serverFn/fixture')
  const success = { statusCode: 200, cookies: ['session=a; Secure', 'state=b; Secure'] }
  const reply = await web.serve(mutation, context, async request => {
    assert.equal(request.headers.host, 'fixture.invalid')
    channel('assemble.worker-commit').publish(undefined)
    return success
  }, send)
  assert.deepEqual(reply.cookies, success.cookies)
  await web.serve(mutation, context, async () => ({ statusCode: 200, body: '{"ok":false}' }), send)
  assert.deepEqual(wakeDelays, [0])
  const ack = { statusCode: 200, body: '{"type":5}' }
  const card = { type: 7, data: { content: 'private fixture', components: [{ type: 1, components: [
    { type: 2, custom_id: 'private fixture key', disabled: true }, { type: 2, disabled: false },
  ] }] } }
  const cardLog = spy.method(console, 'info', () => {})
  try {
    const body = Buffer.from(JSON.stringify(card)).toString('base64')
    const update = { statusCode: 200, isBase64Encoded: true, body }
    ping.requestContext.timeEpoch = Date.now()
    assert.equal(await web.serve(ping, context, async () => update, send), update)
    await web.serve(ping, context, async () => ({ ...update, statusCode: 503 }), send)
    ping.requestContext.timeEpoch = Date.now() - 2700
    assert.equal((await web.serve(ping, context, async () => update, send)).statusCode, 503)
    assert.deepEqual(cardLog.mock.calls.map(call => call.arguments), [
      [JSON.stringify({ event: 'discord_card_update_ack', callback_type: 7, disabled_buttons: 1 })],
    ])
    assert.deepEqual(wakeDelays, [0])
  } finally { cardLog.mock.restore() }
  const slowQueue = signal => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }))
  ping.requestContext.timeEpoch = Date.now()
  const started = performance.now()
  assert.equal(await web.serve(ping, context, async () => ack, slowQueue), ack)
  assert.ok(performance.now() - started < 1000)
  ping.requestContext.timeEpoch = Date.now() - 2700
  const expired = await web.serve(ping, context, () => assert.fail('Expired request reached Nitro'), send, () => assert.fail('Expired request reached SSM'))
  assert.equal(expired.statusCode, 503)
  assert.deepEqual(wakeDelays, [0])
  ping.requestContext.timeEpoch = Date.now() - 2450
  const slowConfig = async signal => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('SSM timeout')), { once: true }))
  const timedOut = await web.serve(ping, context, () => assert.fail('SSM timeout reached Nitro'), send, slowConfig)
  assert.equal(timedOut.statusCode, 503)
  // Providers/imports can ignore abort. A late type 5 or a late rejection must never wake a worker.
  for (const slow of ['settings', 'nitro']) {
    ping.requestContext.timeEpoch = Date.now() - 2350
    let finish
    const delayed = () => new Promise((resolve, reject) => { finish = slow === 'settings' ? reject : resolve })
    const before = performance.now()
    const reply = await web.serve(ping, context, slow === 'nitro' ? delayed : () => assert.fail('Late configuration reached Nitro'),
      send, slow === 'settings' ? delayed : async () => {})
    assert.equal(reply.statusCode, 503)
    assert.ok(performance.now() - before < 500)
    finish(slow === 'settings' ? new Error('late config') : ack)
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(wakeDelays, [0])
  }
  ping.requestContext.timeEpoch = Date.now()
  assert.equal(await web.serve(ping, context, async () => ack, send), ack)
  assert.deepEqual(wakeDelays, [0, 0])
  const jobs = []
  const fake = [async () => {}, async (_, mode) => jobs.push(mode), async () => jobs.push('steam'), async () => { jobs.push('profiles') }]
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date())
  const message = body => ({ eventSource: 'aws:sqs', body })
  await worker.run({ Records: [message('wake'),message('wake')] }, context, ...fake)
  await worker.run({ task: 'sweep' }, context, ...fake)
  await worker.run({ task: 'steam' }, context, ...fake)
  await worker.run({ task: 'profiles' }, context, ...fake)
  await worker.run({ Records: [message('wake'),message('profiles:'+date),message('profiles:'+date)] }, context, ...fake)
  await worker.run({ Records: [message('profiles:2001-01-01')] }, context, ...fake)
  assert.deepEqual(jobs, ['wake','sweep','steam','profiles','wake','profiles'])
  const delays = []
  await worker.run({ task: 'profiles' }, context, ...fake.slice(0,3), async () => 301, async (day,delay) => { assert.equal(day,date); delays.push(delay) })
  assert.deepEqual(delays,[301])
  await assert.rejects(worker.run({ Records: [message('unrecognized')] },context,...fake))
  await assert.rejects(worker.run({ task: 'other' }, context, ...fake))
  console.log('Passed packaged SSR/assets, signed base64 PING, SSM cache, commit/queue deadline, cookies and worker dispatch')
} finally {
  mock.closeAllConnections()
  await new Promise(resolve => mock.close(resolve))
}
