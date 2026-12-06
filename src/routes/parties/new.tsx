import { createFileRoute, redirect } from '@tanstack/react-router'
import { isCatalogGameId } from '../../modules/games/catalog-id.js'
import { RecruitmentForm } from '../../components/parties/recruitment-form'
import { kstPeriodDefaults } from '../../components/parties/party-date'
import type { GameChoice } from '../../components/games/game-picker'
import type { Viewer } from '../../components/layout/app-shell'
import { getViewer } from '../../server/identity.functions'
import { getInterestGame } from '../../server/game-interests.functions'

type NewPartySearch = { readonly gameAppId?: number }

function appIdSearch(value: unknown): number | undefined {
  if (!isCatalogGameId(value)) return undefined
  return value
}

export const Route = createFileRoute('/parties/new')({
  validateSearch: (search: Record<string, unknown>): NewPartySearch => ({ gameAppId: appIdSearch(search.gameAppId) }),
  loaderDeps: ({ search }) => ({ gameAppId: search.gameAppId }),
  loader: async ({ deps }): Promise<{ readonly defaults: ReturnType<typeof kstPeriodDefaults>; readonly initialGame?: GameChoice; readonly viewer: Viewer }> => {
    const { gameAppId } = deps
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: `/parties/new${gameAppId === undefined ? '' : `?gameAppId=${gameAppId}`}` } })
    const interestGame = gameAppId === undefined ? null : await getInterestGame({ data: { appId: gameAppId } })
    const initialGame = interestGame ? { appId: interestGame.appId, imageUrl: interestGame.imageUrl, ...(interestGame.officialUrl ? { officialUrl: interestGame.officialUrl } : {}), ...(interestGame.localizedName ? { localizedName: interestGame.localizedName } : {}), name: interestGame.name } : undefined
    return { defaults: kstPeriodDefaults(new Date()), ...(initialGame ? { initialGame } : {}), viewer }
  },
  component: NewParty,
})

function NewParty() {
  return <RecruitmentForm {...Route.useLoaderData()} />
}
