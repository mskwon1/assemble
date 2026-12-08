import { Link, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Avatar } from '../ui/avatar'
import { selectWorkspace } from '../../server/identity.functions.js'
import { Icon } from '../ui/icon'
import { ThemePicker } from './theme-preference'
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
  { to: '/parties', label: '모집', icon: 'people' },
  { to: '/games', label: '게임', icon: 'gamepad' },
  { to: '/calendar', label: '캘린더', icon: 'calendar' },
] as const

export function PartyBackLink({ eventId }: { readonly eventId: string }) {
  return <Link className="input-back" params={{ eventId }} to="/parties/$eventId"><Icon name="chevron-left" size={18} />모집으로</Link>
}

function AccountMenu({ viewer, hydrated }: { readonly viewer: Viewer; readonly hydrated: boolean }) {
  const root = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      if (root.current?.open && event.target instanceof Node && !root.current.contains(event.target)) root.current.open = false
    }
    document.addEventListener('pointerdown', dismissOutside)
    return () => document.removeEventListener('pointerdown', dismissOutside)
  }, [])
  const [logoutError, setLogoutError] = useState<string>()
  const [isSigningOut, setIsSigningOut] = useState(false)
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

  const workspaces = viewer.workspaces ?? []
  const workspaceName = workspaces.find(workspace => workspace.id === viewer.workspaceId)?.name ?? workspaces[0]?.name
  return <details className="account-menu" ref={root} suppressHydrationWarning
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false }}
    onKeyDown={event => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.currentTarget.open = false
        event.currentTarget.querySelector('summary')?.focus()
      }
    }}>
    <summary aria-label={`계정 및 서버 메뉴, ${viewer.displayName}`} title="계정 및 서버 메뉴">
      <Avatar name={viewer.displayName} src={viewer.profileImageUrl ?? undefined} />
    </summary>
    <div className="account-panel" onClick={event => {
      if (event.target instanceof Element && event.target.closest('a') && root.current) root.current.open = false
    }}>
      <div className="account-identity"><strong>{viewer.displayName}</strong>{workspaces.length <= 1 && workspaceName && <span>{workspaceName}</span>}</div>
      <div className="account-group">
        <Link className="account-item" to="/me/parties"><Icon name="clock" />내 약속</Link>
        <Link className="account-item" to="/settings"><Icon name="settings" />내 설정</Link>
      </div>
      {workspaces.length > 1 && <div className="account-workspaces">
        <label><span>서버 전환</span>
          <select aria-label="서버 전환, 현재 Discord 서버" className="field-input workspace-picker" value={viewer.workspaceId} disabled={!hydrated || isSwitching || isSigningOut} onChange={event => void changeWorkspace(Number(event.target.value))}>
            {workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
          </select>
        </label>
        {scopeError && <p className="field-error" role="alert">{scopeError}</p>}
      </div>}
      <div className="account-group"><span className="account-caption">화면 테마</span><ThemePicker /></div>
      {viewer.role === 'admin' && <div className="account-group">
        <span className="account-caption">서버 관리</span>
        <Link className="account-item" to="/admin/recruitments"><Icon name="people" />모집 관리</Link>
        <Link className="account-item" to="/admin/invitations"><Icon name="invite" />회원·초대 관리</Link>
        <Link className="account-item" to="/admin/discord-events"><Icon name="calendar" />Discord 이벤트</Link>
      </div>}
      <div className="account-group">
        <button className="account-item sign-out" disabled={!hydrated || isSwitching || isSigningOut} onClick={signOut} type="button"><Icon name="log-out" />{isSigningOut ? '로그아웃 중' : '로그아웃'}</button>
        {logoutError && <p className="field-error" role="alert">{logoutError}</p>}
      </div>
    </div>
  </details>
}

export function AppShell({ children, focusBack, focusTitle, showNavigation = true, viewer }: {
  readonly children: ReactNode
  readonly focusBack?: ReactNode
  readonly focusTitle?: string
  readonly showNavigation?: boolean
  readonly viewer?: Viewer
}) {
  const pathname = useRouterState({ select: state => state.location.pathname })
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => setHydrated(true), [])
  return <div className="app-shell" data-workspace-id={viewer?.workspaceId} data-app-ready={hydrated ? 'true' : 'false'}>
    {(showNavigation || focusBack || viewer) && <header className="shell-header">
      <div className="shell-header-inner">
        {focusBack ?? <Link activeOptions={{ exact: true }} aria-label="어셈블 홈" aria-current={pathname === '/' ? 'page' : undefined} className="app-brand" to="/"><Brand /></Link>}
        {focusTitle && <strong className="shell-focus-title" title={focusTitle}>{focusTitle}</strong>}
        {showNavigation && <nav aria-label="주요 탐색" className="primary-nav">
          {navigation.map(({ label, icon, to }) => <Link key={to} className="nav-link" to={to} activeOptions={{ exact: true }}
            aria-current={pathname === to ? 'page' : to === '/parties' && pathname.startsWith('/parties/') ? 'location' : undefined}>
            <Icon name={icon} size={19} /><span>{label}</span>
          </Link>)}
        </nav>}
        {viewer && <AccountMenu key={pathname} viewer={viewer} hydrated={hydrated} />}
      </div>
    </header>}
    {children}
    {!viewer && <div className="public-theme"><ThemePicker /></div>}
  </div>
}
