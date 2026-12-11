import { recordRejection, recordRequestCause } from '../../observability/request.server.js'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { APIError, addOAuthServerContext, getOAuthState } from 'better-auth/api'
import { betterAuth } from 'better-auth'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from '../../db/schema.js'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { workspaceCookie } from '../../lib/workspace.js'
import { discordMembershipRequiredCode, enrollmentFlowHeader, partyDestination, partyEntryHeader, type LoginRejection } from '../../lib/enrollment.js'
import { boundEnrollmentIntent } from './enrollment-flow.server.js'
import { handleOAuthCookies } from './oauth-cookies.server.js'
import { discordOAuthSecurity } from './discord-oauth.server.js'
import {
  activateMember, assertDiscordAccountBinding, assertEnrollmentIntent, verifyEnrollmentGuild, loginMembership,
  enrollmentWorkspaceForUser, DiscordMembershipRequired, DiscordLookupUnavailable, EnrollmentAccountMismatch,
  EnrollmentUnavailable, InactiveMember, IdentityError, PartyUnavailable, enterPartyWorkspace, verifyPartyEntry,
} from './service.js'

type Auth = {
  readonly api: {
    readonly getSession: (context: {
      readonly headers: Headers
      readonly query: { readonly disableCookieCache: boolean }
    }) => Promise<{ readonly user: { readonly id: string } } | null>
  }
  readonly handler: (request: Request) => Promise<Response>
}

let authInstance: Auth | undefined
let authPool: Pool | undefined
const dayInSeconds = 24 * 60 * 60

async function loginContext() {
  const state = await getOAuthState<{ enrollmentIntentId?: string; partyEntry?: string }>()
  const intent = state?.serverContext?.enrollmentIntentId
  const party = partyDestination(state?.serverContext?.partyEntry)
  return { intentId: typeof intent === 'string' ? intent : undefined, eventId: party?.slice('/parties/'.length) }
}

function rejectLogin(reason: LoginRejection) {
  recordRejection(reason)
  return { error: reason === 'auth_discord_membership_required' ? discordMembershipRequiredCode : reason }
}

function loginFailure(error: unknown) {
  if (error instanceof DiscordMembershipRequired) return rejectLogin('auth_discord_membership_required')
  if (error instanceof InactiveMember) return rejectLogin('auth_inactive_member')
  if (error instanceof PartyUnavailable) return rejectLogin('auth_party_unavailable')
  if (error instanceof EnrollmentAccountMismatch) return rejectLogin('auth_invite_account_mismatch')
  if (error instanceof EnrollmentUnavailable) return rejectLogin('auth_invite_unavailable')
  recordRequestCause(error)
  return { error: error instanceof DiscordLookupUnavailable ? 'auth_discord_lookup_failed' : 'validation_failed' }
}

function partyLoginTarget(body: unknown) {
  if (!body || typeof body !== 'object' || !('provider' in body) || body.provider !== 'discord' ||
      'idToken' in body || 'newUserCallbackURL' in body || !('callbackURL' in body)) return
  return partyDestination(body.callbackURL)
}

function discordSubject(source: unknown): string | undefined {
  if (!source || typeof source !== 'object') return undefined
  const oauth = 'oauth' in source ? source.oauth : undefined
  if (!oauth || typeof oauth !== 'object' || !('profile' in oauth)) return undefined
  const profile = oauth.profile
  if (!profile || typeof profile !== 'object' || !('id' in profile)) return undefined
  return typeof profile.id === 'string' || typeof profile.id === 'number' ? String(profile.id) : undefined
}

function oauthAction(source: unknown): string | undefined {
  return source && typeof source === 'object' && 'action' in source && typeof source.action === 'string'
    ? source.action
    : undefined
}

export function getAuth(): Auth {
  if (authInstance) return authInstance
  const secret = process.env.BETTER_AUTH_SECRET
  const clientId = process.env.DISCORD_CLIENT_ID
  const clientSecret = process.env.DISCORD_CLIENT_SECRET
  if (!secret) throw new IdentityError('BETTER_AUTH_SECRET is required.')
  const pool = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) })
  const database = drizzle({ client: pool, schema })

  const auth = betterAuth({
    baseURL: process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
    secret,
    session: { expiresIn: 30 * dayInSeconds, updateAge: dayInSeconds },
    onAPIError: { errorURL: '/login', onError: (error) => recordRequestCause(error) },
    ...(process.env.AWS_LAMBDA_FUNCTION_NAME ? { logger: { disabled: true } } : {}),
    database: drizzleAdapter(database, {
      provider: 'pg',
      schema: { user: schema.authUser, session: schema.authSession, account: schema.authAccount, verification: schema.authVerification },
      usePlural: false,
    }),
    emailAndPassword: { enabled: false },
    disabledPaths: ['/link-social', '/unlink-account', '/get-access-token', '/refresh-token', '/account-info', '/update-user', '/change-email', '/delete-user'],
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    socialProviders: clientId && clientSecret ? {
      discord: {
        clientId,
        clientSecret,
        disableDefaultScope: true,
        scope: ['identify'],
        mapProfileToUser: (profile) => ({
          email: `${profile.id}@discord.placeholder.invalid`,
          emailVerified: false,
          name: profile.global_name || profile.username || 'Discord 친구',
          image: profile.image_url,
        }),
      },
    } : {},
    hooks: {
      before: async (context) => {
        if (!context.request) return
        const requestURL = new URL(context.request.url)
        if (!requestURL.pathname.endsWith('/sign-in/social')) return
        const flow = context.request.headers.get(enrollmentFlowHeader)
        const partyEntry = context.request.headers.get(partyEntryHeader)
        if (partyEntry !== null) {
          const party = partyLoginTarget(context.body)
          const origin = new URL(process.env.BETTER_AUTH_URL ?? 'http://localhost:3000').origin
          if (partyEntry !== 'continue' || !party || flow !== null || context.request.headers.get('origin') !== origin) {
            throw new APIError('BAD_REQUEST', { message: 'Invalid party login.' })
          }
          await addOAuthServerContext({ partyEntry: party })
          return
        }
        if (flow === null) return
        const intentId = boundEnrollmentIntent(flow, context.request.headers.get('cookie'))
        if (!intentId) throw new APIError('BAD_REQUEST', { message: 'Invitation is unavailable for this login.' })
        try {
          await assertEnrollmentIntent(intentId)
        } catch (error: unknown) {
          if (!(error instanceof IdentityError)) throw error
          throw new APIError('BAD_REQUEST', { message: 'Invitation is unavailable for this login.' })
        }
        await addOAuthServerContext({ enrollmentIntentId: intentId })
      },
    },
    user: {
      changeEmail: { enabled: false },
      deleteUser: { enabled: false },
      validateUserInfo: async ({ source, user }) => {
        const subject = discordSubject(source)
        if (!subject) return { error: 'Only Discord identities are allowed.' }
        const action = oauthAction(source)
        const authUserId = typeof user.id === 'string' ? user.id : undefined
        const { intentId, eventId } = await loginContext()
        try {
          if (action === 'create-user') {
            if (eventId) {
              await verifyPartyEntry(eventId, subject)
              return
            }
            if (!intentId) return rejectLogin('auth_signup_required')
            await verifyEnrollmentGuild(intentId, subject)
            return
          }
          if (action !== 'sign-in' || !authUserId) return { error: 'Unsupported Discord authentication action.' }
          await assertDiscordAccountBinding(authUserId, subject)
          if (eventId) {
            await enterPartyWorkspace({ authUserId, discordSubject: subject, eventId })
            return
          }
          if (!intentId) {
            const membership = await loginMembership(authUserId)
            if (membership === 'active') return
            return rejectLogin(membership === 'inactive' ? 'auth_inactive_member' : 'auth_signup_required')
          }
          await activateMember({ authUserId, discordSubject: subject, intentId })
        } catch (error) {
          return loginFailure(error)
        }
      },
    },
    databaseHooks: {
      account: {
        create: {
          after: async (account) => {
            const providerId = typeof account.providerId === 'string' ? account.providerId : undefined
            const authUserId = typeof account.userId === 'string' ? account.userId : undefined
            const subject = typeof account.accountId === 'string' ? account.accountId : undefined
            if (providerId !== 'discord' || !authUserId || !subject) return
            const { intentId, eventId } = await loginContext()
            try {
              if (eventId) {
                await enterPartyWorkspace({ authUserId, discordSubject: subject, eventId })
              } else {
                if (!intentId) throw new IdentityError('An invitation is required.')
                await activateMember({ authUserId, discordSubject: subject, intentId })
              }
            } catch (error) {
              // The SDK otherwise flattens failures during provisioning to unable_to_create_user.
              const { error: code } = loginFailure(error)
              throw new APIError('FORBIDDEN', { code, message: code })
            }
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const userId = typeof session.userId === 'string' ? session.userId : undefined
            if (!userId) return false
            const client = await pool.connect()
            try {
              const member = await client.query("SELECT 1 FROM members WHERE auth_user_id = $1 AND status = 'active' LIMIT 1", [userId])
              return Boolean(member.rowCount)
            } finally {
              client.release()
            }
          },
          after: async (session, context) => {
            if (!context) return
            const state = await getOAuthState<{ readonly enrollmentIntentId?: string }>()
            const intent = state?.serverContext?.enrollmentIntentId
            if (typeof intent !== 'string') return
            const workspaceId = await enrollmentWorkspaceForUser(intent, session.userId)
            if (workspaceId) context.setCookie(workspaceCookie, String(workspaceId), {
              path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.BETTER_AUTH_URL?.startsWith('https:') ?? false,
            })
          },
        },
      },
    },
    plugins: [discordOAuthSecurity, tanstackStartCookies()],
  })
  authInstance = { api: auth.api, handler: request => handleOAuthCookies(request, auth.handler) }
  authPool = pool
  return authInstance
}

export async function resetAuthForTesting(): Promise<void> {
  authInstance = undefined
  const pool = authPool
  authPool = undefined
  if (pool) await pool.end()
}
