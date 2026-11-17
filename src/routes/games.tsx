import { createFileRoute, redirect } from '@tanstack/react-router'
import { useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { GamePicker, type GameChoice } from '../components/games/game-picker'
import { Badge } from '../components/ui/badge'
import { Card } from '../components/ui/card'
import { getViewer } from '../server/identity.functions'
import { searchGames } from '../server/games.functions'

export const Route = createFileRoute('/games')({
  loader: async (): Promise<Viewer> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/games' } })
    return viewer
  },
  component: Games,
})

function selectedName(game: GameChoice): string {
  const original = game.name ?? '이름 없는 게임'
  return game.localizedName && game.localizedName !== original ? `${game.localizedName} (${original})` : original
}

function Games() {
  const viewer = Route.useLoaderData()
  const [selected, setSelected] = useState<GameChoice>()
  return <AppShell viewer={viewer}><main className="page stack"><header><p className="eyebrow">모집에 사용할 게임</p><h1 className="page-title">게임 찾기</h1><p className="support-text">함께 플레이할 게임을 찾아 선택하세요.</p></header><Card className="stack-small"><GamePicker onSearch={(query) => searchGames({ data: { query } })} onSelect={setSelected} />{selected ? <p aria-live="polite" className="game-choice"><Badge tone="success">선택됨</Badge> {selectedName(selected)}</p> : null}</Card></main></AppShell>
}
