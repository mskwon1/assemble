import { Link, useRouterState } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { Avatar } from '../ui/avatar'
import { Button } from '../ui/button'
import { selectWorkspace } from '../../server/identity.functions.js'
import { Icon } from '../ui/icon'
import { Brand } from './brand'

export type Viewer = {
  readonly displayName: string
  readonly id: string
  readonly profileImageUrl: string | null
  readonly role: 'admin' | 'member'
  readonly workspaceId?: number
  readonly workspaces?: readonly { id: number; name: string }[]
}

const navigation = [
  { to: '/', label: '모집' },
  { to: '/games', label: '게임' },
  { to: '/me/parties', label: '내 약속' },
  { to: '/calendar', label: '캘린더' },
] as const

export function AppShell({ children, focusBack, showNavigation = true, viewer }: { readonly children: ReactNode; readonly focusBack?: ReactNode; readonly showNavigation?: boolean; readonly viewer?: Viewer }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const [hydrated, setHydrated] = useState(false)
  const [logoutError, setLogoutError] = useState<string>()
  const [isSigningOut, setIsSigningOut] = useState(false)

  useEffect(() => setHydrated(true), [])

  const [isSwitching, setIsSwitching] = useState(false)
  const [scopeError, setScopeError] = useState<string>()
  async function changeWorkspace(id: number) {
    setIsSwitching(true)
    setScopeError(undefined)
    try {
      await selectWorkspace({ data: id })
      window.location.assign('/')
    } catch {
      setScopeError('서버를 전환할 수 없습니다. 소속을 다시 확인하십시오.')
      setIsSwitching(false)
    }
  }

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
      setLogoutError('로그아웃하지 못했습니다. 잠시 후 다시 시도하십시오.')
      setIsSigningOut(false)
    }
  }

  const accountControls = viewer ? <div className="viewer-bar">
    <div className="viewer-profile viewer-account">
      <Avatar name={viewer.displayName} src={viewer.profileImageUrl ?? undefined} />
      <div className="viewer-account-copy">
        <strong>{viewer.displayName}</strong>
        {viewer.workspaces && viewer.workspaces.length > 1
          ? <select aria-label="현재 Discord 서버" className="field-input workspace-picker" value={viewer.workspaceId} disabled={!hydrated || isSwitching} onChange={event => void changeWorkspace(Number(event.target.value))}>
              {viewer.workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
            </select>
          : <p className="support-text">{viewer.workspaces?.[0]?.name || 'Discord 계정'}</p>}
      </div>
    </div>
    <div className="viewer-actions">
      <Link className="button button-ghost button-compact" to="/settings">내 설정</Link>
      {viewer.role === 'admin' ? <><Link className="button button-secondary button-compact" to="/admin/invitations">초대 관리</Link><Link className="button button-secondary button-compact" to="/admin/discord-events">Discord 이벤트</Link></> : null}
      <Button compact disabled={!hydrated || isSigningOut} onClick={signOut} variant="ghost">{isSigningOut ? '로그아웃 중' : '로그아웃'}</Button>
    </div>
    {scopeError ? <p className="field-error viewer-error" role="alert">{scopeError}</p> : null}
    {logoutError ? <p aria-live="polite" className="field-error viewer-error" role="alert">{logoutError}</p> : null}
  </div> : null

  return (
    <div className="app-shell" data-workspace-id={viewer?.workspaceId} data-app-ready={hydrated ? 'true' : 'false'}>
      {viewer || showNavigation || focusBack ? <header className="shell-header">
        <div className={focusBack ? 'shell-header-inner input-topbar' : 'shell-header-inner'}>
          {focusBack}
          {showNavigation ? <Link aria-label="어셈블 모집" className="app-brand" to="/">
            <Brand />
          </Link> : null}
          {showNavigation ? <nav aria-label="주요 탐색" className="bottom-nav">
            <div className="bottom-nav-inner">
              {navigation.map(({ label, to }) => <Link aria-current={pathname === to ? 'page' : undefined} className="nav-link" key={to} to={to}>{label}</Link>)}
            </div>
          </nav> : null}
          {focusBack && viewer ? <details className="focus-account"
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false }}
            onKeyDown={event => { if (event.key === 'Escape') {
              event.currentTarget.open = false
              event.currentTarget.querySelector('summary')?.focus()
            } }}>
            <summary aria-label={`계정 및 서버 메뉴, ${viewer.displayName}`}>
              <Avatar name={viewer.displayName} src={viewer.profileImageUrl ?? undefined} />
              <span>{viewer.displayName}</span><Icon name="chevron-down" size={14} />
            </summary>
            <div className="focus-account-panel">{accountControls}</div>
          </details> : accountControls}
        </div>
      </header> : null}
      {children}
    </div>
  )
}
