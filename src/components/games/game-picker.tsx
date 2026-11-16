import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../ui/button'
import { Field } from '../ui/field'
import { Icon } from '../ui/icon'

export type GameChoice = {
  readonly appId: number
  readonly imageUrl: string | null
  readonly name: string | null
}

const maximumSteamAppId = 2_147_483_647

function gameCoverSource({ appId, imageUrl }: GameChoice): string | undefined {
  const provided = imageUrl?.trim()
  if (provided) return provided
  if (!Number.isSafeInteger(appId) || appId < 1 || appId > maximumSteamAppId) return undefined
  return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`
}

export function GameCover({ game }: { readonly game: GameChoice }) {
  const source = gameCoverSource(game)
  const [failedSource, setFailedSource] = useState<string>()
  const imageRef = useRef<HTMLImageElement>(null)

  useEffect(() => {
    if (source && imageRef.current?.complete && imageRef.current.naturalWidth === 0) setFailedSource(source)
  }, [source])

  if (!source || failedSource === source) return <span aria-label="게임 이미지 없음" className="game-cover game-cover-fallback" role="img"><Icon name="gamepad" size={16} /><span>이미지 없음</span></span>
  return <img alt="" className="game-cover" onError={() => setFailedSource(source)} ref={imageRef} src={source} />
}

export function GamePicker({ onSearch, onSelect }: { readonly onSearch: (query: string) => Promise<readonly GameChoice[]>; readonly onSelect?: (game: GameChoice) => void }) {
  const [hydrated, setHydrated] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly GameChoice[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'empty'>('idle')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!query.trim()) return
    setStatus('loading')
    try {
      const next = await onSearch(query)
      setResults(next)
      setStatus(next.length ? 'idle' : 'empty')
    } catch {
      setStatus('error')
    }
  }

  useEffect(() => setHydrated(true), [])
  return <section aria-busy={status === 'loading'} aria-label="게임 검색" className="game-picker stack-small">
    <form className="game-search-form" onSubmit={submit}>
      <Field hint="게임 이름의 일부만 입력해도 찾을 수 있어요." label="게임 이름" onChange={(event) => { setQuery(event.target.value); setStatus('idle') }} placeholder="예: Stardew Valley" value={query} />
      <Button disabled={!hydrated || status === 'loading'} type="submit">{status === 'loading' ? '검색 중' : '검색'}</Button>
    </form>
    {status === 'error' ? <p className="field-error" role="alert">게임을 찾지 못했습니다. 잠시 후 다시 검색해 주세요.</p> : null}
    {status === 'empty' ? <p className="support-text" role="status">저장된 게임 목록에서 찾지 못했어요. 다른 이름으로 검색해 보세요.</p> : null}
    {results.length ? <ul aria-label="검색 결과" className="game-result-list">{results.map((game) => <li key={game.appId}><button className="game-result" onClick={() => onSelect?.(game)} type="button"><GameCover game={game} /><span><strong>{game.name ?? '이름 없는 게임'}</strong></span></button></li>)}</ul> : null}
  </section>
}
