import { defineConfig } from '@playwright/test'
import { testDatabaseUrl } from './tests/e2e/test-database'

const testAuthSecret = 't03-browser-fixture-secret-for-local-test-only'

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: process.env.CI ? 'on-first-retry' : 'off',
    screenshot: process.env.CI ? 'only-on-failure' : 'off',
  },
  webServer: {
    command: 'pnpm test:e2e:server',
    env: {
      BETTER_AUTH_SECRET: testAuthSecret,
      BETTER_AUTH_URL: 'http://127.0.0.1:3100',
      DATABASE_URL: testDatabaseUrl,
      DISCORD_BOT_TOKEN: '',
      DISCORD_CLIENT_ID: 'browser-test-discord-client',
      DISCORD_CLIENT_SECRET: 'browser-test-discord-secret',
      DISCORD_EVENTS_PUBLIC_ORIGIN: 'https://game-schedule.example',
      DISCORD_GUILD_ID: 'browser-test-guild',
      TEST_DATABASE_URL: testDatabaseUrl,
    },
    url: 'http://127.0.0.1:3100/status',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
