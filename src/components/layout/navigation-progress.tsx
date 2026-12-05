import { useRouterState } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

export function NavigationProgress() {
  const navigating = useRouterState({ select: state => {
    const previous = state.resolvedLocation
    return state.status === 'pending' && !!previous &&
      (state.location.pathname !== previous.pathname || state.location.searchStr !== previous.searchStr)
  } })
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!navigating) {
      setVisible(false)
      return
    }
    const timer = window.setTimeout(() => setVisible(true), 120)
    return () => window.clearTimeout(timer)
  }, [navigating])

  if (!navigating || !visible) return null
  return <div aria-label="페이지 이동 중" className="navigation-progress" role="progressbar"><span /></div>
}
