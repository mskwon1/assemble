import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { browserTheme, normalizeTheme, themeCookie, ThemeContext, useThemePreference } from '../components/layout/theme-preference'
import { type ReactNode } from 'react'
import favicon from '../assets/brand/fox-favicon.png?url&no-inline'
import { NavigationProgress } from '../components/layout/navigation-progress'
import '../styles.css'

const initialTheme = createIsomorphicFn()
  .server(() => normalizeTheme(getCookie(themeCookie)))
  .client(() => { try { return browserTheme() } catch { return 'dark' as const } })

export const Route = createRootRoute({
  loader: () => ({ theme: initialTheme() }),
  headers: () => ({ Vary: 'Cookie', 'Cache-Control': 'private, no-cache' }),
  head: () => ({
    links: [{ rel: 'icon', type: 'image/png', sizes: '64x64', href: favicon }],
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'application-name', content: 'Assemble', lang: 'en' },
      { title: '어셈블' },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: ReactNode }) {
  const preference = useThemePreference(Route.useLoaderData()?.theme ?? 'dark')
  return (
    <html lang="ko" data-theme={preference.theme}>
      <head>
        <HeadContent />
        <meta name="theme-color" content={preference.theme === 'light' ? '#F2F3F5' : '#1E1F22'} />
        <meta name="color-scheme" content={preference.theme} />
      </head>
      <body>
        <NavigationProgress />
        <ThemeContext.Provider value={preference}>{children}</ThemeContext.Provider>
        <Scripts />
      </body>
    </html>
  )
}
