import { useEffect, useRef } from 'react'
import { isKakaoMobile, kakaoBrowserLink, type KakaoEntry } from '../lib/kakao-browser'

const attempted = 'assemble.kakao.external.attempted'

// Mounted only after hydration, before the user starts Discord OAuth.
export function KakaoBrowserLink({ entry }: { entry: KakaoEntry }) {
  const link = useRef<HTMLAnchorElement>(null)
  const current = new URL(window.location.href)
  const href = isKakaoMobile(navigator.userAgent) ? kakaoBrowserLink(current, entry) : undefined
  const automatic = ('inviteToken' in entry || Boolean(entry.returnTo)) && !current.searchParams.has('external')

  useEffect(() => {
    if (!automatic || !href || !link.current) return
    try {
      if (sessionStorage.getItem(attempted)) return
      sessionStorage.setItem(attempted, '1')
    } catch {
      // Without a persistent loop guard, leave the choice to the user.
      return
    }
    link.current.click()
  }, [automatic, href])

  if (!href) return null
  return <div className="stack-small">
    <a ref={link} className="button button-secondary" href={href} rel="noreferrer">기본 브라우저로 열기</a>
    <p className="support-text">열리지 않으면 카카오톡 메뉴에서 다른 브라우저를 선택하거나 여기서 로그인할 수 있습니다.</p>
  </div>
}
