import { type ReactNode } from 'react'

type BadgeTone = 'neutral' | 'success' | 'warning' | 'error'

export function Badge({ children, tone = 'neutral' }: { readonly children: ReactNode; readonly tone?: BadgeTone }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}
