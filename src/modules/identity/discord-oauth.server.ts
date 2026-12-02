import type { BetterAuthPlugin } from 'better-auth'
import { createAuthMiddleware } from 'better-auth/api'
import { generateCodeChallenge, validateAuthorizationCode } from 'better-auth/oauth2'

const issuer = 'https://discord.com'

export const discordOAuthSecurity: BetterAuthPlugin = {
  id: 'assemble-discord-oauth',
  init({ socialProviders }) {
    const discord = socialProviders.find(provider => provider.id === 'discord')
    if (!discord) return
    const options = discord.options
    if (!options?.clientSecret) throw new Error('Discord OAuth requires confidential client credentials.')

    // The bundled Discord provider omits the verifier that Better Auth stores with state.
    // Keep its account identity, profile mapping, scopes and refresh implementation.
    const originalAuthorizationURL = discord.createAuthorizationURL
    discord.issuer = issuer
    discord.createAuthorizationURL = async input => {
      const url = await originalAuthorizationURL(input)
      url.searchParams.set('code_challenge', await generateCodeChallenge(input.codeVerifier))
      url.searchParams.set('code_challenge_method', 'S256')
      return url
    }
    discord.validateAuthorizationCode = input => {
      if (!input.codeVerifier) throw new Error('Missing Discord PKCE verifier.')
      return validateAuthorizationCode({ ...input, options, tokenEndpoint: issuer + '/api/oauth2/token' })
    }
  },
  hooks: {
    before: [{
      matcher: ctx => ctx.path === '/callback/:id' && ctx.params?.id === 'discord',
      handler: createAuthMiddleware(async ctx => {
        if (ctx.method === 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET' } })
        const query = ctx.request && new URL(ctx.request.url).searchParams
        if (!ctx.query?.code && !query?.has('code')) return
        const issuers = query?.getAll('iss') ?? []
        if (issuers.length === 1 && issuers[0] === issuer) return
        // Let the SDK consume the one-time state and follow the original flow's error URL.
        return { context: { query: { error: 'invalid_issuer', error_description: '' } } }
      }),
    }],
  },
}
