import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Icon } from '../ui/icon'

export type Theme = 'light' | 'dark'
export const themeCookie = 'assemble_theme'
export const ThemeContext = createContext<{ theme: Theme; choose: (theme: Theme) => void } | null>(null)

export function normalizeTheme(value: string | undefined): Theme {
  return value === 'light' ? 'light' : 'dark'
}

export function browserTheme(): Theme {
  const entry = document.cookie.split('; ').find(item => item.startsWith(themeCookie + '='))
  return normalizeTheme(entry?.slice(themeCookie.length + 1))
}

export function useThemePreference(initial: Theme) {
  const [theme, setTheme] = useState(initial)
  const sessionOnly = useRef(false)

  useEffect(() => {
    function refresh() {
      if (document.visibilityState === 'hidden' || sessionOnly.current) return
      try { setTheme(browserTheme()) } catch { /* Keep the current theme when cookies are unavailable. */ }
    }
    refresh()
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  function choose(next: Theme) {
    setTheme(next)
    try {
      const secure = location.protocol === 'https:' ? '; Secure' : ''
      document.cookie = themeCookie + '=' + next + '; Path=/; Max-Age=31536000; SameSite=Lax' + secure
      sessionOnly.current = browserTheme() !== next
    } catch { sessionOnly.current = true }
  }
  return { theme, choose }
}

export function ThemePicker() {
  const preference = useContext(ThemeContext)
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  if (!preference) return null
  return <div className="theme-picker" role="group" aria-label="화면 테마">
    {(['light', 'dark'] as const).map(mode =>
      <button key={mode} type="button" aria-pressed={preference.theme === mode} disabled={!ready}
        onClick={() => preference.choose(mode)}>
        <Icon name={mode === 'light' ? 'sun' : 'moon'} size={16} />{mode === 'light' ? '라이트' : '다크'}
      </button>)}
  </div>
}
