import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'

import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runtimeSettings } from './settings.mjs'

const ssm = new SSMClient({ maxAttempts: 1 })
let configured = false

export async function configureRuntime(signal) {
  if (configured) return
  const response = await ssm.send(new GetParameterCommand({ Name: process.env.CONFIG_PARAMETER + ':' + process.env.CONFIG_VERSION, WithDecryption: true }), { abortSignal: signal })
  let input
  try { input = JSON.parse(response.Parameter.Value) } catch { throw new Error('Invalid runtime configuration JSON') }
  const { DATABASE_CA_PEM, ...values } = runtimeSettings(input)
  if (DATABASE_CA_PEM) {
    const ca = join(tmpdir(), 'hamyeonhaji-postgres-ca.pem')
    await writeFile(ca, DATABASE_CA_PEM, { mode: 0o600 })
    const url = new URL(values.DATABASE_URL)
    url.searchParams.set('sslrootcert', ca)
    values.DATABASE_URL = url.toString()
  }
  Object.assign(process.env, values)
  configured = true
}
