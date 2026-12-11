import { useEffect, useState } from 'react'
import { enrollmentFlowHeader, partyEntryHeader } from '../lib/enrollment'
import { safeReturnTo } from '../lib/safe-return-to'
import type { KakaoEntry } from '../lib/kakao-browser'
import { KakaoBrowserLink } from './kakao-browser-link'
import { Button } from './ui/button'

type LoginOptions = { flow?: string; enrollment?: string; returnTo?: string }

export function PartyEntryNotice() {
  return <p className="support-text">처음이라면 해당 서버의 어셈블에 가입됩니다. 모집 참가는 상세 화면에서 직접 선택합니다.</p>
}

export function DiscordLoginButton({ prepare, kakaoEntry, partyEntry = false, ...options }: LoginOptions & { prepare?: () => Promise<LoginOptions | undefined>; kakaoEntry?: KakaoEntry; partyEntry?: boolean }) {
  const [ready, setReady] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string>()
  useEffect(() => setReady(true), [])
  async function begin() {
    setStarting(true); setError(undefined)
    try {
      const login = prepare ? await prepare() : options
      if (!login) return
      const returnTo = safeReturnTo(login.returnTo)
      const retry = new URLSearchParams({ returnTo })
      if (login.enrollment) retry.set('enrollment', login.enrollment)
      if (login.flow) retry.set('flow', login.flow)
      const response = await fetch('/api/auth/sign-in/social', {
        method: 'POST', credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          ...(login.flow ? { [enrollmentFlowHeader]: login.flow } : {}),
          ...(partyEntry ? { [partyEntryHeader]: 'continue' } : {}),
        },
        body: JSON.stringify({ provider: 'discord', callbackURL: returnTo, errorCallbackURL: '/login?' + retry }),
      })
      if (response.status === 400 && login.flow) {
        setError('이 탭의 초대를 확인할 수 없습니다. 받은 초대 링크를 다시 여십시오.')
        setStarting(false)
        return
      }
      const payload = await response.json()
      if (!response.ok || typeof payload?.url !== 'string') throw new Error('Discord sign-in unavailable')
      window.location.assign(payload.url)
    } catch {
      setError('Discord 로그인을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.')
      setStarting(false)
    }
  }
  return <>{error && <p className="field-error" role="alert">{error}</p>}
    {ready && !starting && !error && kakaoEntry && <KakaoBrowserLink entry={kakaoEntry} />}
    <Button disabled={!ready || starting} onClick={begin}>{starting ? 'Discord 로그인으로 이동 중' : partyEntry ? 'Discord로 계속하기' : 'Discord로 로그인'}</Button></>
}
