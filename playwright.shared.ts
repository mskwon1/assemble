import { defineConfig } from '@playwright/test'
import { testDatabaseUrl } from './tests/e2e/test-database'

export const browserTestAuthSecret = 't03-browser-fixture-secret-for-local-test-only'

export function browserConfig(mode: 'production' | 'development') {
  const production = mode === 'production'
  const port = production ? 3101 : 3100
  const baseURL = `http://127.0.0.1:${port}`
  const canary = 'production-*.spec.ts'
  return defineConfig({
    testDir: './tests/e2e',
    ...(production ? { testMatch: canary } : { testIgnore: canary }),
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 2 : 0,
    workers: 1,
    reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
    use: {
      baseURL,
      ...(process.env.ASSEMBLE_E2E_THEME === 'light' && {
        storageState: { cookies: [{ name: 'assemble_theme', value: 'light', domain: '127.0.0.1', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' as const }], origins: [] },
      }),
      trace: process.env.CI ? 'on-first-retry' : 'off',
      screenshot: process.env.CI ? 'only-on-failure' : 'off',
    },
    webServer: {
      command: production ? 'node .output/server/index.mjs' : 'pnpm test:e2e:server',
      env: {
        BETTER_AUTH_SECRET: browserTestAuthSecret,
        BETTER_AUTH_URL: baseURL,
        DATABASE_URL: testDatabaseUrl,
        DISCORD_BOT_TOKEN: '',
        DISCORD_CLIENT_ID: 'browser-test-discord-client',
        DISCORD_CLIENT_SECRET: 'browser-test-discord-secret',
        DISCORD_EVENTS_PUBLIC_ORIGIN: 'https://assemble.example',
        DISCORD_GUILD_ID: 'browser-test-guild',
        HOST: '127.0.0.1',
        PORT: String(port),
        TEST_DATABASE_URL: testDatabaseUrl,
      },
      url: `${baseURL}/status`,
      reuseExistingServer: !production && !process.env.CI,
      timeout: 120_000,
    },
  })
}
