import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import { type ReactNode } from 'react'
import favicon from '../assets/brand/fox-favicon.png?url&no-inline'
import { NavigationProgress } from '../components/layout/navigation-progress'
import '../styles.css'

export const Route = createRootRoute({
  head: () => ({
    links: [{ rel: 'icon', type: 'image/png', sizes: '64x64', href: favicon }],
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'theme-color', content: '#1E1F22' },
      { name: 'color-scheme', content: 'dark' },
      { name: 'application-name', content: 'Assemble', lang: 'en' },
      { title: '어셈블' },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <HeadContent />
      </head>
      <body>
        <NavigationProgress />
        {children}
        <Scripts />
      </body>
    </html>
  )
}
