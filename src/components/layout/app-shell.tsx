import { Link, useRouterState } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { Avatar } from '../ui/avatar'
import { Button } from '../ui/button'

export type Viewer = {
  readonly displayName: string
  readonly id: string
  readonly profileImageUrl: string | null
  readonly role: 'admin' | 'member'
}

const navigation = [
  { to: '/', label: '모집' },
  { to: '/me/parties', label: '내 약속' },
  { to: '/calendar', label: '캘린더' },
] as const

export function AppShell({ children, showNavigation = true, viewer }: { readonly children: ReactNode; readonly showNavigation?: boolean; readonly viewer?: Viewer }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const [hydrated, setHydrated] = useState(false)
  const [logoutError, setLogoutError] = useState<string>()
  const [isSigningOut, setIsSigningOut] = useState(false)

  useEffect(() => setHydrated(true), [])

  async function signOut() {
    setIsSigningOut(true)
    setLogoutError(undefined)
    try {
      const response = await fetch('/api/auth/sign-out', {
        body: JSON.stringify({}),
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      })
      if (!response.ok) throw new Error('sign-out failed')
      window.location.assign('/login')
    } catch {
      setLogoutError('로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.')
      setIsSigningOut(false)
    }
  }

  return (
    <div className="app-shell" data-app-ready={hydrated ? 'true' : 'false'}>
      {viewer ? <header className="viewer-bar">
        <div className="viewer-profile">
          <Avatar name={viewer.displayName} src={viewer.profileImageUrl ?? undefined} />
          <div>
            <strong>{viewer.displayName}</strong>
            <p className="support-text">Discord 계정</p>
          </div>
        </div>
        <div className="viewer-actions">
          <Link className="button button-ghost button-compact" to="/settings">내 설정</Link>
          {viewer.role === 'admin' ? <><Link className="button button-secondary button-compact" to="/admin/invitations">초대 관리</Link><Link className="button button-secondary button-compact" to="/admin/discord-events">Discord 이벤트</Link></> : null}
          <Button compact disabled={!hydrated || isSigningOut} onClick={signOut} variant="ghost">{isSigningOut ? '로그아웃 중' : '로그아웃'}</Button>
        </div>
        {logoutError ? <p aria-live="polite" className="field-error viewer-error" role="alert">{logoutError}</p> : null}
      </header> : null}
      {showNavigation ? <nav aria-label="주요 탐색" className="bottom-nav">
        <div className="bottom-nav-inner">
          {navigation.map(({ label, to }) => <Link aria-current={pathname === to ? 'page' : undefined} className="nav-link" key={to} to={to}>{label}</Link>)}
        </div>
      </nav> : null}
      {children}
    </div>
  )
}
