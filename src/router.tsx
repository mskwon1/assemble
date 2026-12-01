import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  let initialGuide = typeof window !== 'undefined' && window.location.pathname === '/guide'
  const router = createRouter({
    routeTree,
    // The server-rendered guide can already be scrolled while the first link is pressed.
    scrollRestoration: ({ location }) => !initialGuide || location.pathname !== '/guide' || Boolean(location.hash) || window.scrollY === 0,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
  })
  if (initialGuide) {
    const unsubscribe = router.subscribe('onRendered', () => {
      initialGuide = false
      unsubscribe()
    })
  }
  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
