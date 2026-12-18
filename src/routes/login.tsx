import { createFileRoute, redirect } from '@tanstack/react-router'
import { LoginCard, type LoginSearch } from '../components/login-card'
import { loginErrorCode } from '../lib/login-feedback'
import { kakaoReturnTo } from '../lib/kakao-browser'
import { getLoginAvailability } from '../server/identity.functions'

function searchValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return undefined
  return value.find((item): item is string => typeof item === 'string')
}

export const Route = createFileRoute('/login')({
  loaderDeps: ({ search }) => ({
    destination: search.external === 'kakao' && !search.error && !search.flow && !search.enrollment
      ? kakaoReturnTo(search.returnTo) : undefined,
  }),
  loader: async ({ deps }) => {
    const availability = await getLoginAvailability()
    if (availability.signedIn && deps.destination) throw redirect({ href: deps.destination, replace: true })
    return availability
  },
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    external: searchValue(search.external),
    flow: searchValue(search.flow),
    enrollment: searchValue(search.enrollment),
    error: loginErrorCode(search.error),
    returnTo: searchValue(search.returnTo),
  }),
  component: Login,
})

function Login() {
  return <LoginCard {...Route.useLoaderData()} search={Route.useSearch()} />
}
