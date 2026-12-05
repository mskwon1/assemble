import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { CatalogCursor } from '../../modules/games/service'
import { Button } from '../ui/button'
import { Icon } from '../ui/icon'

export type GameChoice = {
  readonly appId: number
  readonly imageUrl: string | null
  readonly name: string | null
  readonly officialUrl?: string
  readonly localizedName?: string
  readonly reviewCount?: number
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
  const format = new Intl.NumberFormat('ko-KR')
  const parts = []
  if (game.reviewCount !== undefined) parts.push('Steam 리뷰 ' + format.format(game.reviewCount) + '개')
  if (game.currentPlayers !== undefined) parts.push('최근 집계 · Steam ' + format.format(game.currentPlayers) + '명')
  return parts.length ? parts.join(' · ') : undefined
}

export function GamePicker({ disabled = false, onSearch, onSelect }: { readonly disabled?: boolean; readonly onSearch: (query: string, after?: CatalogCursor) => Promise<{ games: readonly GameChoice[]; nextCursor: CatalogCursor | null }>; readonly onSelect?: (game: GameChoice) => void }) {
  const [hydrated, setHydrated] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly GameChoice[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'empty'>('idle')
  const [activeIndex, setActiveIndex] = useState<number>()
  const [open, setOpen] = useState(false)
  const [nextCursor, setNextCursor] = useState<CatalogCursor | null>(null)
  const [moreState, setMoreState] = useState<'idle' | 'loading' | 'error'>('idle')
  const pendingPage = useRef(false)
  const advanceFrom = useRef<number | undefined>(undefined)
  const listboxId = useId()
  const pickerRef = useRef<HTMLElement>(null)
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
    pendingPage.current = false
    advanceFrom.current = undefined
    setMoreState('idle')
    cancelScheduledSearch()
  }

  async function search(nextQuery: string) {
    invalidateSearch()
    const sequence = searchSequence.current
    setNextCursor(null)
    setOpen(false)
    setStatus('loading')
    setActiveIndex(undefined)
    try {
      const next = await onSearch(nextQuery.trim())
      if (sequence !== searchSequence.current) return
      setResults(next.games)
      setNextCursor(next.nextCursor)
      setOpen(next.games.length > 0)
      setStatus(next.games.length ? 'idle' : 'empty')
    } catch {
      if (sequence !== searchSequence.current) return
      setResults([])
      setOpen(false)
      setStatus('error')
    }
  }

  async function loadMore() {
    if (!open || !nextCursor || pendingPage.current) return
    pendingPage.current = true
    const sequence = searchSequence.current
    setMoreState('loading')
    try {
      const next = await onSearch(query.trim(), nextCursor)
      if (sequence !== searchSequence.current) return
      const shown = new Set(results.map(game => game.appId))
      const fresh = next.games.filter(game => !shown.has(game.appId))
      setResults([...results, ...fresh])
      setNextCursor(next.nextCursor)
      if (fresh.length && advanceFrom.current !== undefined) {
        const boundary = advanceFrom.current
        setActiveIndex(index => index === boundary ? boundary + 1 : index)
      }
      setMoreState('idle')
    } catch {
      if (sequence === searchSequence.current) setMoreState('error')
    } finally {
      if (sequence === searchSequence.current) {
        pendingPage.current = false
        advanceFrom.current = undefined
      }
    }
  }

  function scheduleSearch(nextQuery: string, delay = 300) {
    invalidateSearch()
    searchTimer.current = setTimeout(() => { void search(nextQuery) }, delay)
  }

  function select(game: GameChoice) {
    invalidateSearch()
    setQuery(game.localizedName ?? game.name ?? '')
    setResults([])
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
    if (results.length === 0 || status === 'loading') return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      if (activeIndex === results.length - 1 && nextCursor) {
        advanceFrom.current = activeIndex
        void loadMore()
      } else {
        setActiveIndex(current => current === undefined ? 0 : Math.min(current + 1, results.length - 1))
      }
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
  const activeId = activeIndex === undefined ? undefined : results[activeIndex]?.appId
  useEffect(() => {
    if (open && activeId !== undefined) document.getElementById(`${listboxId}-${activeId}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeId, listboxId, open])
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) dismissResults()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  return <section ref={pickerRef} aria-label="게임 검색" className="game-picker" onKeyDown={(event) => {
    if (event.key === 'Escape' && !composing.current && !event.nativeEvent.isComposing) dismissResults()
  }} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) dismissResults()
  }}>
    <label className="field-label" htmlFor={`${listboxId}-input`}>게임 이름</label>
    <form className="game-search-form" onSubmit={submit}>
      <input
        className="field-input" id={`${listboxId}-input`} role="combobox"
        aria-activedescendant={open && activeIndex !== undefined ? `${listboxId}-${results[activeIndex]!.appId}` : undefined}
        aria-description="한글이나 영문으로 검색하고 방향키와 Enter로 선택합니다."
        aria-autocomplete="list" aria-controls={open ? listboxId : undefined} aria-expanded={open}
        disabled={disabled || !hydrated} placeholder="예: 스타듀 밸리" value={query}
        onChange={(event) => changeQuery(event.target.value)}
        onCompositionStart={() => { composing.current = true; invalidateSearch() }}
        onCompositionEnd={(event) => { composing.current = false; scheduleSearch(event.currentTarget.value) }}
        onFocus={() => {
          if (composing.current || status === 'loading') return
          if (results.length) setOpen(true)
          else void search(query)
        }}
        onKeyDown={keyDown}
      />
      <Button aria-disabled={status === 'loading'} disabled={disabled || !hydrated} type="submit"><Icon name="search" size={17} />검색</Button>
    </form>
    {open || status !== 'idle' ? <div className="game-search-popup">
      {status === 'loading' && <p className="support-text" role="status">검색 중…</p>}
      {status === 'error' && <p className="field-error" role="alert">게임을 찾지 못했습니다. 잠시 후 다시 검색하십시오.</p>}
      {status === 'empty' && <p className="support-text" role="status">{query.trim() ? '저장된 게임 목록에서 찾지 못했습니다. 다른 이름으로 검색하십시오.' : '아직 보여줄 추천 게임이 없습니다. 게임 이름을 입력해 검색하십시오.'}</p>}
      {open && status === 'idle' && <>
        <p className="search-caption">{query.trim() ? '검색 결과' : '추천 게임'} · {results.length}개 표시</p>
        <ul aria-label="검색 결과" className="game-result-list" id={listboxId} role="listbox" onScroll={event => {
          const list = event.currentTarget
          if (moreState === 'idle' && list.scrollHeight - list.scrollTop - list.clientHeight <= 48) void loadMore()
        }}>
          {results.map((game, index) => <li key={game.appId} role="presentation">
            <button aria-selected={index === activeIndex} className="game-result" disabled={disabled}
              id={`${listboxId}-${game.appId}`} onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(game)} role="option" tabIndex={-1} type="button">
              <GameCover game={game} />
              <span><strong>{gameLabel(game)}</strong>{gamePopularity(game) ? <small>{gamePopularity(game)}</small> : null}</span>
            </button>
          </li>)}
        </ul>
        {moreState === 'loading' && <small role="status">다음 결과를 불러오는 중입니다.</small>}
        {moreState === 'error' && <button className="button button-secondary button-compact" type="button"
          onMouseDown={event => event.preventDefault()} onClick={() => { void loadMore() }}>다음 결과 다시 시도</button>}
      </>}
    </div> : null}
  </section>
}
