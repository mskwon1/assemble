export const parameterName = '/hamyeonhaji/prod/runtime'
const required = [
  'DATABASE_URL', 'BETTER_AUTH_SECRET', 'DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN',
  'DISCORD_GUILD_ID', 'DISCORD_APPLICATION_ID', 'DISCORD_PUBLIC_KEY', 'DISCORD_COMMAND_CHANNEL_ID',
  'DISCORD_INTERACTION_ENCRYPTION_KEY',
]

export function runtimeSettings(input) {
  const values = {}
  for (const name of required) {
    if (typeof input?.[name] !== 'string' || !input[name].trim()) throw new Error('Missing runtime setting: ' + name)
    values[name] = input[name]
  }
  let url
  try { url = new URL(values.DATABASE_URL) } catch { throw new Error('Invalid PostgreSQL URL') }
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || url.searchParams.get('sslmode') !== 'verify-full') {
    throw new Error('Database connection requires PostgreSQL and sslmode=verify-full')
  }
  if (!/^[a-f0-9]{64}$/i.test(values.DISCORD_PUBLIC_KEY) ||
      Buffer.from(values.DISCORD_INTERACTION_ENCRYPTION_KEY, 'base64').length !== 32 ||
      values.BETTER_AUTH_SECRET.length < 32) throw new Error('Check Discord keys and the Better Auth secret length')
  for (const name of ['STEAM_API_KEY', 'DATABASE_CA_PEM']) {
    if (typeof input[name] === 'string' && input[name].trim()) values[name] = input[name]
  }
  return values
}
