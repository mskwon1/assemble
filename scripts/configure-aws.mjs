import { readFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'
import { SSMClient, PutParameterCommand } from '@aws-sdk/client-ssm'
import { parameterName, runtimeSettings } from '../infra/runtime/settings.mjs'

const args = process.argv.slice(2)
const files = args.filter(arg => !arg.startsWith('--'))
if (!files.length || args.some(arg => arg.startsWith('--') && !['--check', '--overwrite'].includes(arg))) {
  throw new Error('Usage: node scripts/configure-aws.mjs <env-file> [<override-file>] [--check] [--overwrite]')
}
const fields = {}
for (const file of files) Object.assign(fields, parseEnv(await readFile(file, 'utf8')))
const values = runtimeSettings(fields)
const url = new URL(values.DATABASE_URL)
if (url.port !== '6543' || !url.hostname.endsWith('.pooler.supabase.com')) {
  throw new Error('Use the Supabase transaction pooler URL on port 6543')
}
const value = JSON.stringify(values)
if (Buffer.byteLength(value) > 4096) throw new Error('Runtime settings exceed the SSM Standard 4 KiB limit')
if (args.includes('--check')) console.log('Runtime settings validated locally')
else {
  const client = new SSMClient({ region: 'ap-northeast-2' })
  const result = await client.send(new PutParameterCommand({
    Name: parameterName, Tier: 'Standard', Type: 'SecureString', Value: value, Overwrite: args.includes('--overwrite'),
  }))
  console.log('Saved encrypted runtime settings in Seoul. Set config_version = ' + result.Version)
}
