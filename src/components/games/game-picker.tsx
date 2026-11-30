import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '../ui/button'
import { Field } from '../ui/field'
import { Icon } from '../ui/icon'

export type GameChoice = {
  readonly appId: number
  readonly imageUrl: string | null
  readonly name: string | null
  readonly localizedName?: string
  readonly currentPlayers?: number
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

function gameLabel(game: GameChoice): string {
  const original = game.name ?? '이름 없는 게임'
  return game.localizedName && game.localizedName !== original ? `${game.localizedName} (${original})` : original
}

function gamePopularity(game: GameChoice): string | undefined {
  if (game.currentPlayers === undefined) return undefined
  return `최근 집계 · Steam ${new Intl.NumberFormat('ko-KR').format(game.currentPlayers)}명`
}

export function GamePicker({ disabled = false, onSearch, onSelect }: { readonly disabled?: boolean; readonly onSearch: (query: string) => Promise<readonly GameChoice[]>; readonly onSelect?: (game: GameChoice) => void }) {
  const [hydrated, setHydrated] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly GameChoice[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'empty'>('idle')
  const [activeIndex, setActiveIndex] = useState<number>()
  const [open, setOpen] = useState(false)
  const listboxId = useId()
  const searchSequence = useRef(0)
  const composing = useRef(false)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function cancelScheduledSearch() {
    if (searchTimer.current !== undefined) {
      clearTimeout(searchTimer.current)
      searchTimer.current = undefined
    }
  }

  function invalidateSearch() {
    searchSequence.current += 1
    cancelScheduledSearch()
  }

  async function search(nextQuery: string) {
    const sequence = ++searchSequence.current
    cancelScheduledSearch()
    setStatus('loading')
    setActiveIndex(undefined)
    try {
      const next = await onSearch(nextQuery.trim())
      if (sequence !== searchSequence.current) return
      setResults(next)
      setOpen(next.length > 0)
      setStatus(next.length ? 'idle' : 'empty')
    } catch {
      if (sequence !== searchSequence.current) return
      setResults([])
      setOpen(false)
      setStatus('error')
    }
  }

  function scheduleSearch(nextQuery: string, delay = 300) {
    invalidateSearch()
    searchTimer.current = setTimeout(() => { void search(nextQuery) }, delay)
  }

  function select(game: GameChoice) {
    invalidateSearch()
    onSelect?.(game)
    setActiveIndex(undefined)
    setOpen(false)
    setStatus('idle')
  }

  function dismissResults() {
    invalidateSearch()
    setActiveIndex(undefined)
    setOpen(false)
    setStatus('idle')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (composing.current || disabled || status === 'loading') return
    await search(query)
  }

  function changeQuery(next: string) {
    invalidateSearch()
    setQuery(next)
    setResults([])
    setActiveIndex(undefined)
    setOpen(false)
    setStatus('idle')
    if (!composing.current) scheduleSearch(next)
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      if (event.key === 'Enter') event.preventDefault()
      return
    }
    if (event.key === 'Escape') {
      dismissResults()
    } else if (results.length === 0) return
    else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((current) => current === undefined ? 0 : Math.min(current + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((current) => current === undefined ? results.length - 1 : Math.max(current - 1, 0))
    } else if (event.key === 'Enter' && open && activeIndex !== undefined) {
      event.preventDefault()
      select(results[activeIndex]!)
    }
  }

  useEffect(() => setHydrated(true), [])
  useEffect(() => () => invalidateSearch(), [])
  useEffect(() => {
    if (disabled) {
      dismissResults()
    }
  }, [disabled])
  useEffect(() => {
    if (open && activeIndex !== undefined) document.getElementById(`${listboxId}-${results[activeIndex]?.appId}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, listboxId, open, results])
  return <section aria-busy={status === 'loading'} aria-label="게임 검색" className="game-picker stack-small">
    <form className="game-search-form" onSubmit={submit}>
      <Field aria-activedescendant={activeIndex === undefined ? undefined : `${listboxId}-${results[activeIndex]!.appId}`} aria-autocomplete="list" aria-controls={open ? listboxId : undefined} aria-expanded={open} disabled={disabled} hint="한글 또는 영문 이름으로 게임을 검색할 수 있습니다. 비워 두면 Steam 인기 게임을 표시합니다. 방향키와 Enter로 선택할 수 있습니다." label="게임 이름" onChange={(event) => changeQuery(event.target.value)} onCompositionEnd={(event) => { composing.current = false; scheduleSearch(event.currentTarget.value) }} onCompositionStart={() => { composing.current = true; invalidateSearch() }} onFocus={() => { if (!composing.current && results.length === 0 && status !== 'loading') void search(query) }} onKeyDown={keyDown} placeholder="예: 스타듀 밸리" role="combobox" value={query} />
      <Button aria-disabled={status === 'loading'} disabled={disabled || !hydrated} type="submit">{status === 'loading' ? '검색 중' : '검색'}</Button>
    </form>
    {status === 'error' ? <p className="field-error" role="alert">게임을 찾지 못했습니다. 잠시 후 다시 검색하십시오.</p> : null}
    {status === 'empty' ? <p className="support-text" role="status">{query.trim() ? '저장된 게임 목록에서 찾지 못했습니다. 다른 이름으로 검색하십시오.' : '아직 보여줄 Steam 인기 게임이 없습니다. 게임 이름을 입력해 검색하십시오.'}</p> : null}
    {open ? <><p className="support-text">주요 게임은 최근 Steam 동시접속자 순으로 표시합니다.</p><ul aria-label="검색 결과" className="game-result-list" id={listboxId} role="listbox">{results.map((game, index) => <li key={game.appId}><button aria-selected={index === activeIndex} className="game-result" disabled={disabled} id={`${listboxId}-${game.appId}`} onClick={() => select(game)} role="option" type="button"><GameCover game={game} /><span><strong>{gameLabel(game)}</strong>{gamePopularity(game) ? <small>{gamePopularity(game)}</small> : null}</span></button></li>)}</ul></> : null}
  </section>
}
