import { Link, useRouterState } from '@tanstack/react-router'
import { type ReactNode } from 'react'

const navigation = [
  { to: '/', label: '모집' },
  { to: '/me/parties', label: '내 약속' },
  { to: '/calendar', label: '캘린더' },
] as const

export function AppShell({ children }: { readonly children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  return (
    <div className="app-shell">
      <nav aria-label="주요 탐색" className="bottom-nav">
        <div className="bottom-nav-inner">
          {navigation.map(({ label, to }) => <Link aria-current={pathname === to ? 'page' : undefined} className="nav-link" key={to} to={to}>{label}</Link>)}
        </div>
      </nav>
      {children}
    </div>
  )
}
