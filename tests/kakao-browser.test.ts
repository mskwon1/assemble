import { describe, expect, it } from 'vitest'
import { isKakaoMobile, kakaoBrowserLink, kakaoReturnTo } from '../src/lib/kakao-browser'

const event = '08c73f2e-777f-4437-a867-6a004e443b60'
const round = '6c6ff70b-c02a-4501-9a03-689bbc05f094'
const token = 'a'.repeat(43)
const origin = 'https://assemble.example'

describe('KakaoTalk browser handoff', () => {
  it.each([
    ['Android 14; wv KAKAOTALK 11.2.0', true],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Kakaotalk/11.0', true],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X) Mobile/15E148 KAKAOTALK', true],
    ['Mozilla/5.0 (Windows NT 10.0) KAKAOTALK', false],
    ['Android 15 Discord/312.0', false],
    ['iPhone Safari', false],
  ] as const)('identifies %s', (ua, expected) => expect(isKakaoMobile(ua)).toBe(expected))

  it.each([
    '/', '/parties', '/parties/' + event, '/parties/' + event + '/edit', '/parties/' + event + '/availability?roundId=' + round,
    '/parties/' + event + '/proposals/' + round, '/parties/' + event + '/transfers/' + round, '/parties/new?gameAppId=-1',
    '/guide?tab=discord', '/settings?welcome=2', '/notifications/confirm?token=' + token, '/admin/invitations', '/calendar',
  ])('keeps the original protected page %s', path => expect(kakaoReturnTo(path)).toBe(path))

  it.each([
    'https://another.example', '//another.example', '/%252fexample.com', '/\\example.com', '/%0a/another.example',
    '/api/auth/callback/discord?code=hidden', '/parties/../api/auth/sign-out', '/login', '/invite/' + token, '/notifications/confirm?token=short',
  ])('rejects %s', path => {
    expect(kakaoReturnTo(path)).toBeUndefined()
    expect(kakaoBrowserLink(new URL('/login', origin), { returnTo: path })).toBeUndefined()
  })

  it('passes only the approved route fields to the same origin', () => {
    const href = kakaoBrowserLink(new URL('/login?extra=secret#hash', origin), {
      returnTo: '/parties/new?gameAppId=42&code=secret&state=secret#fragment',
    })!
    expect(new URL(href).searchParams.get('url')).toBe(origin + '/login?external=kakao&returnTo=%2Fparties%2Fnew%3FgameAppId%3D42')
    const invite = 's1.' + event + '.' + token
    const shared = kakaoBrowserLink(new URL('/invite/' + invite + '?extra=secret', origin), { inviteToken: invite })!
    expect(new URL(shared).searchParams.get('url')).toBe(origin + '/invite/' + invite + '?external=kakao')
  })

  it.each(['code', 'state', 'flow', 'enrollment', 'error'])('leaves %s in its original browser', key => {
    expect(kakaoBrowserLink(new URL('/login?' + key + '=secret', origin), { returnTo: '/' })).toBeUndefined()
  })
})
