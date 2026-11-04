import { Client } from 'pg'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../../src/db/database-url.js'
import { migrateDatabase } from '../../src/db/migrate.js'
import { getAuth, resetAuthForTesting } from '../../src/modules/identity/auth.js'

export const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })

export type OAuthStart = {
  readonly cookies: string
  readonly state: string
}

function cookiePairs(response: Response): string {
  return response.headers.getSetCookie()
    .map((value) => value.slice(0, value.indexOf(';')))
    .filter(Boolean)
    .join('; ')
}

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<readonly T[]> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    return (await client.query<T>(sql, values)).rows
  } finally {
    await client.end()
  }
}

export async function execute(sql: string, values: unknown[] = []): Promise<void> {
  await query(sql, values)
}

export async function resetIdentityTables(): Promise<void> {
  await execute('TRUNCATE enrollment_intents, invitations, members, account, session, verification, "user" CASCADE')
}

export function configureOAuthEnvironment(): void {
  process.env.DATABASE_URL = connectionString
  process.env.BETTER_AUTH_URL = 'http://localhost:3000'
  process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-long-enough-for-local-only-use'
  process.env.KAKAO_CLIENT_ID = 'test-kakao-client-id'
  process.env.KAKAO_CLIENT_SECRET = 'test-kakao-client-secret'
}

export async function startKakaoOAuth(enrollmentIntentId?: string): Promise<OAuthStart> {
  await resetAuthForTesting()
  const response = await getAuth().handler(new Request('http://localhost:3000/api/auth/sign-in/social', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(enrollmentIntentId ? { cookie: `enrollment_intent=${enrollmentIntentId}` } : {}),
    },
    body: JSON.stringify({ provider: 'kakao', callbackURL: '/' }),
  }))
  expect(response.status).toBe(200)
  const body = await response.json() as { readonly url: string }
  const state = new URL(body.url).searchParams.get('state')
  expect(state).toBeTruthy()
  return { state: state!, cookies: [cookiePairs(response), ...(enrollmentIntentId ? [`enrollment_intent=${enrollmentIntentId}`] : [])].filter(Boolean).join('; ') }
}

export async function completeKakaoOAuth(start: OAuthStart, kakaoSubject: string): Promise<Response> {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url === 'https://kauth.kakao.com/oauth/token') {
      return Response.json({ access_token: `token-${kakaoSubject}`, token_type: 'bearer' })
    }
    if (url === 'https://kapi.kakao.com/v2/user/me') {
      return Response.json({ id: kakaoSubject, properties: { nickname: `Kakao ${kakaoSubject}`, profile_image: `https://images.example.test/${kakaoSubject}.png` } })
    }
    throw new Error(`Unexpected external request in OAuth test: ${url}`)
  })
  try {
    return await getAuth().handler(new Request(`http://localhost:3000/api/auth/callback/kakao?code=code-${kakaoSubject}&state=${encodeURIComponent(start.state)}`, {
      headers: { cookie: start.cookies },
    }))
  } finally {
    fetchSpy.mockRestore()
  }
}

export async function completeKakaoOAuthConcurrently(callbacks: readonly { readonly start: OAuthStart; readonly kakaoSubject: string }[]): Promise<readonly Response[]> {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : undefined
    const url = request?.url ?? String(input)
    if (url === 'https://kauth.kakao.com/oauth/token') {
      const body = request ? await request.clone().text() : String(init?.body ?? '')
      const code = new URLSearchParams(body).get('code')
      if (!code?.startsWith('code-')) throw new Error(`Unexpected Kakao token request: ${body}`)
      return Response.json({ access_token: `token-${code.slice('code-'.length)}`, token_type: 'bearer' })
    }
    if (url === 'https://kapi.kakao.com/v2/user/me') {
      const authorization = request?.headers.get('authorization') ?? (init?.headers instanceof Headers ? init.headers.get('authorization') : undefined)
      const subject = authorization?.replace(/^Bearer token-/, '')
      if (!subject) throw new Error('Kakao user-info request had no test access token.')
      return Response.json({ id: subject, properties: { nickname: `Kakao ${subject}` } })
    }
    throw new Error(`Unexpected external request in OAuth test: ${url}`)
  })
  try {
    return await Promise.all(callbacks.map(({ start, kakaoSubject }) => getAuth().handler(new Request(`http://localhost:3000/api/auth/callback/kakao?code=code-${kakaoSubject}&state=${encodeURIComponent(start.state)}`, {
      headers: { cookie: start.cookies },
    }))))
  } finally {
    fetchSpy.mockRestore()
  }
}

export function sessionCookie(response: Response): string {
  return cookiePairs(response)
}

export function installOAuthFixture(): void {
  beforeEach(async () => {
    configureOAuthEnvironment()
    await migrateDatabase({ purpose: 'test' })
    await resetAuthForTesting()
    await resetIdentityTables()
  })
  afterEach(async () => {
    await resetAuthForTesting()
    await resetIdentityTables()
  })
}
