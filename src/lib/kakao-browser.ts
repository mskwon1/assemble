import { safeReturnTo } from './safe-return-to'

export function isKakaoMobile(userAgent: string): boolean {
  return /\bKAKAOTALK\b/i.test(userAgent) && /Android|iPhone|iPad|iPod|Macintosh.*Mobile/i.test(userAgent)
}

const pages = new Set([
  '/', '/parties', '/games', '/calendar', '/me/parties', '/focus-demo',
  '/admin/invitations', '/admin/recruitments', '/admin/discord-events', '/admin/discord-channel-status',
])
const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}'
const partyPage = new RegExp('^/parties/' + uuid + '(?:/edit|/availability|/(?:proposals|transfers)/' + uuid + ')?$', 'i')
const roundId = new RegExp('^' + uuid + '$', 'i')

// Only reconstruct links emitted by protected page loaders. Never relay an arbitrary
// same-origin endpoint or copy the login page's OAuth query into the app scheme.
export function kakaoReturnTo(value: string | undefined): string | undefined {
  const path = safeReturnTo(value, '')
  if (!path) return undefined
  const { pathname, searchParams } = new URL(path, 'https://assemble.invalid')
  if (pages.has(pathname)) return pathname
  if (partyPage.test(pathname)) {
    const round = searchParams.get('roundId')
    return pathname.endsWith('/availability') && round && roundId.test(round) ? pathname + '?roundId=' + round : pathname
  }
  if (pathname === '/guide') return searchParams.get('tab') === 'discord' ? '/guide?tab=discord' : pathname
  if (pathname === '/parties/new') {
    const game = searchParams.get('gameAppId')
    return game && /^-?\d{1,10}$/.test(game) ? pathname + '?gameAppId=' + game : pathname
  }
  if (pathname === '/settings') {
    const workspace = searchParams.get('welcome')
    return workspace && /^\d{1,10}$/.test(workspace) ? pathname + '?welcome=' + workspace : pathname
  }
  if (pathname === '/notifications/confirm') {
    const token = searchParams.get('token')
    if (token && /^[A-Za-z0-9_-]{32,128}$/.test(token)) return pathname + '?token=' + token
  }
  return undefined
}

export type KakaoEntry = { inviteToken: string } | { returnTo?: string }

export function kakaoBrowserLink(current: URL, entry: KakaoEntry) {
  if (['code', 'state', 'flow', 'enrollment', 'error'].some(key => current.searchParams.has(key))) return
  const destination = new URL('/login', current.origin)
  destination.searchParams.set('external', 'kakao')
  if ('inviteToken' in entry) {
    // This token has already been validated by the invitation preview.
    destination.pathname = '/invite/' + encodeURIComponent(entry.inviteToken)
  } else {
    const target = kakaoReturnTo(entry.returnTo ?? '/')
    if (!target) return
    destination.searchParams.set('returnTo', target)
  }
  return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(destination.href)
}
