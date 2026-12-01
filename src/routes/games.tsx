import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { GameCover, GamePicker, type GameChoice } from '../components/games/game-picker'
import { Avatar } from '../components/ui/avatar'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import type { InterestGame, SteamCommunityTag } from '../modules/games/interests'
import { getInterestGame, listInterestGames, refreshGameTags, setGameInterest } from '../server/game-interests.functions'
import { getViewer } from '../server/identity.functions'
import { searchGames } from '../server/games.functions'

export const Route = createFileRoute('/games')({
  loader: async (): Promise<{ readonly games: readonly InterestGame[]; readonly viewer: Viewer }> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/games' } })
    return { games: await listInterestGames(), viewer }
  },
  component: Games,
})

function selectedName(game: GameChoice | InterestGame): string {
  const original = game.name ?? '이름 없는 게임'
  return game.localizedName && game.localizedName !== original ? `${game.localizedName} (${original})` : original
}

function TagList({ tags }: { readonly tags: readonly SteamCommunityTag[] }) {
  if (tags.length === 0) return null
  return <ul aria-label="Steam 인기 태그" className="steam-tag-list">{tags.slice(0, 5).map((tag) => <li className="steam-tag" key={tag.id}>{tag.name}</li>)}</ul>
}

function InterestCard({ ready, changing, error, game, onToggle }: { readonly ready: boolean; readonly changing: boolean; readonly error?: string; readonly game: InterestGame; readonly onToggle: (game: InterestGame) => void }) {
  return <li className="interest-game">
    <GameCover game={game} />
    <div className="interest-game__body">
      <strong className="interest-game__title">{selectedName(game)}</strong>
      <div className="interest-game__meta"><span>관심 {game.interestCount}명</span></div>
      {game.interestedMembers.length > 0 && <ul aria-label="관심을 표시한 친구" className="participant-list interest-members">
        {game.interestedMembers.map((member, index) => <li key={index}>
          <Avatar name={member.displayName} src={member.profileImageUrl ?? undefined} />
          <span>{member.displayName}</span>
        </li>)}
      </ul>}
      <TagList tags={game.tags} />
      <div className="interest-game__actions">
        <Button aria-pressed={game.interested} disabled={!ready || changing} onClick={() => onToggle(game)} type="button" variant={game.interested ? 'secondary' : 'primary'}>{changing ? '저장 중' : game.interested ? '관심 취소' : '관심 있습니다'}</Button>
        <Link className="button button-ghost" search={{ gameAppId: game.appId }} to="/parties/new">이 게임으로 모집 만들기</Link>
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </div>
  </li>
}

function Games() {
  const { games: initialGames, viewer } = Route.useLoaderData()
  const [byId, setById] = useState(() => new Map(initialGames.map((game) => [game.appId, game])))
  const [ready, setReady] = useState(false)
  const [selectedId, setSelectedId] = useState<number>()
  const [selectionError, setSelectionError] = useState<string>()
  const [saving, setSaving] = useState<ReadonlySet<number>>(new Set())
  const [interestErrors, setInterestErrors] = useState<ReadonlyMap<number, string>>(new Map())
  const selectionRequest = useRef(0)
  const writes = useRef(new Map<number, number>())
  const selected = selectedId === undefined ? undefined : byId.get(selectedId)
  const games = [...byId.values()].filter((game) => game.interestCount > 0).sort((left, right) =>
    right.interestCount - left.interestCount || (left.name ?? '').localeCompare(right.name ?? '', 'ko') || left.appId - right.appId)

  useEffect(() => setReady(true), [])
  useEffect(() => {
    setById(new Map(initialGames.map((game) => [game.appId, game])))
    setSelectedId(undefined)
  }, [initialGames])

  async function toggleInterest(game: InterestGame) {
    if (saving.has(game.appId)) return
    writes.current.set(game.appId, (writes.current.get(game.appId) ?? 0) + 1)
    setSaving((current) => new Set(current).add(game.appId))
    setInterestErrors((current) => {
      const next = new Map(current)
      next.delete(game.appId)
      return next
    })
    try {
      const updated = await setGameInterest({ data: { appId: game.appId, interested: !game.interested } })
      writes.current.set(game.appId, (writes.current.get(game.appId) ?? 0) + 1)
      setById((current) => new Map(current).set(game.appId, {
        ...updated, tags: current.get(game.appId)?.tags ?? updated.tags,
      }))
    } catch {
      setInterestErrors((current) => new Map(current).set(game.appId, '관심 표시를 저장하지 못했습니다. 다시 시도하십시오.'))
    } finally {
      setSaving((current) => {
        const next = new Set(current)
        next.delete(game.appId)
        return next
      })
    }
  }

  async function select(game: GameChoice) {
    const sequence = ++selectionRequest.current
    const writeAtSelection = writes.current.get(game.appId)
    setSelectedId(undefined)
    setSelectionError(undefined)
    try {
      const found = await getInterestGame({ data: { appId: game.appId } })
      if (sequence !== selectionRequest.current) return
      if (!found) {
        setSelectionError('게임 정보를 찾을 수 없습니다. 다른 게임을 선택하십시오.')
        return
      }
      setById((current) => {
        const entry = current.get(game.appId)
        if (entry && writeAtSelection !== writes.current.get(game.appId)) return current
        return new Map(current).set(game.appId, found)
      })
      setSelectedId(game.appId)
      const tags = await refreshGameTags({ data: { appId: game.appId } }).catch(() => null)
      if (!tags || sequence !== selectionRequest.current) return
      setById((current) => {
        const entry = current.get(game.appId)
        return entry ? new Map(current).set(game.appId, { ...entry, tags }) : current
      })
    } catch {
      if (sequence === selectionRequest.current) setSelectionError('게임 정보를 불러오지 못했습니다. 다시 선택하십시오.')
    }
  }
  return <AppShell viewer={viewer}><main className="page stack">
    <header className="stack-small">
      <h1 className="page-title">게임 찾기</h1>
      <p className="support-text">함께 해보고 싶은 게임에 관심을 표시하면 초대된 친구들이 내 이름과 프로필 사진을 볼 수 있습니다.</p>
    </header>
    <Card className="stack-small">
      <GamePicker onSearch={(query) => searchGames({ data: { query } })} onSelect={(game) => { void select(game) }} />
      {selectionError ? <p className="field-error" role="alert">{selectionError}</p> : null}
      {selected ? <section aria-live="polite" className="stack-small">
        <p className="game-choice"><Badge tone="success">선택됨</Badge> {selectedName(selected)}</p>
        <ul className="interest-game-list"><InterestCard ready={ready} changing={saving.has(selected.appId)} error={interestErrors.get(selected.appId)} game={selected} onToggle={(game) => { void toggleInterest(game) }} /></ul>
      </section> : null}
    </Card>
    <section aria-labelledby="interest-games-title" className="stack">
      <header className="stack-small"><h2 className="section-title" id="interest-games-title">친구들의 관심 게임</h2><p className="support-text">관심을 표시한 친구가 많은 순서입니다.</p></header>
      {games.length ? <ul className="interest-game-list">{games.map((game) => <InterestCard ready={ready} changing={saving.has(game.appId)} error={interestErrors.get(game.appId)} game={game} key={game.appId} onToggle={(game) => { void toggleInterest(game) }} />)}</ul> : <Card><p className="support-text">아직 관심을 남긴 게임이 없습니다. 위에서 게임을 찾아 첫 관심을 남기십시오.</p></Card>}
    </section>
  </main></AppShell>
}
