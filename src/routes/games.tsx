import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { GameCover, GamePicker, type GameChoice } from '../components/games/game-picker'
import { Avatar } from '../components/ui/avatar'
import { Icon } from '../components/ui/icon'
import { GameStoreLink } from '../components/games/steam-price'
import { Button } from '../components/ui/button'
import type { InterestGame, SteamCommunityTag } from '../modules/games/interests'
import { getInterestGame, refreshGameTags, setGameInterest } from '../server/game-interests.functions'
import { getViewer } from '../server/identity.functions'
import { searchGames } from '../server/games.functions'

export const Route = createFileRoute('/games')({
  loader: async (): Promise<Viewer> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/games' } })
    return viewer
  },
  component: GamesPage,
})

function selectedName(game: GameChoice | InterestGame): string {
  const original = game.name ?? '이름 없는 게임'
  return game.localizedName && game.localizedName !== original ? `${game.localizedName} (${original})` : original
}

function TagList({ tags }: { readonly tags: readonly SteamCommunityTag[] }) {
  if (tags.length === 0) return null
  return <ul aria-label="Steam 인기 태그" className="steam-tag-list">{tags.slice(0, 5).map((tag) => <li className="steam-tag" key={tag.id}>{tag.name}</li>)}</ul>
}

function InterestCard({ changing, error, game, onToggle }: { readonly changing: boolean; readonly error?: string; readonly game: InterestGame; readonly onToggle: (game: InterestGame) => void }) {
  const name = selectedName(game)
  return <li className="interest-game">
    <Button className="interest-heart" aria-label="관심 게임" title={game.interested ? '관심 해제' : '관심 추가'} aria-pressed={game.interested} aria-busy={changing} disabled={changing} onClick={() => onToggle(game)} type="button" variant="ghost"><Icon name="heart" size={19} fill={game.interested ? 'currentColor' : 'none'} /></Button>
    <div className="interest-game__cover"><GameCover game={game} /></div>
    <div className="interest-game__title">
      <strong>{name}</strong>
      <GameStoreLink officialUrl={game.officialUrl} appId={game.appId} name={name} />
    </div>
    <TagList tags={game.tags} />
    {game.interestedMembers.length > 0 && <ul aria-label="관심을 표시한 친구" className="interest-members">
      {game.interestedMembers.slice(0, 3).map((member, index) => <li key={index} title={member.displayName}>
        <Avatar initialCount={1} name={member.displayName} src={member.profileImageUrl ?? undefined} />
      </li>)}
    </ul>}
    <Link className="interest-create button button-primary" search={{ gameAppId: game.appId }} to="/parties/new"><Icon name="plus" size={17} />모집 만들기</Link>
    {error ? <p className="field-error" role="alert">{error}</p> : null}
  </li>
}

function GamesPage() {
  const viewer = Route.useLoaderData()
  return <Games key={viewer.id} viewer={viewer} />
}

function Games({ viewer }: { readonly viewer: Viewer }) {
  const [byId, setById] = useState(() => new Map<number, InterestGame>())
  const [selectedId, setSelectedId] = useState<number>()
  const [selectionError, setSelectionError] = useState<string>()
  const [saving, setSaving] = useState<ReadonlySet<number>>(new Set())
  const [interestErrors, setInterestErrors] = useState<ReadonlyMap<number, string>>(new Map())
  const selectionRequest = useRef(0)
  const writes = useRef(new Map<number, number>())
  const selected = selectedId === undefined ? undefined : byId.get(selectedId)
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
      if (game.appId < 0) return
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
    <div className="stack-small">
      <GamePicker onSearch={(query, after) => searchGames({ data: { query, after } })} onSelect={(game) => { void select(game) }} />
      {selectionError ? <p className="field-error" role="alert">{selectionError}</p> : null}
      {selected ? <section aria-label="선택한 게임" aria-live="polite">
        <ul className="interest-game-list"><InterestCard changing={saving.has(selected.appId)} error={interestErrors.get(selected.appId)} game={selected} onToggle={(game) => { void toggleInterest(game) }} /></ul>
      </section> : null}
    </div>
  </main></AppShell>
}
