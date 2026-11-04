import { type HTMLAttributes, type ReactNode } from 'react'

export function Card({ className = '', ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={`card ${className}`} {...props} />
}

export function CardHeader({ children }: { readonly children: ReactNode }) {
  return <header className="stack-small">{children}</header>
}
