import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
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

  function select(game: GameChoice) {
    onSelect?.(game)
    setActiveIndex(undefined)
    setOpen(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const searchedQuery = query.trim()
    if (!searchedQuery) return
    const sequence = ++searchSequence.current
    setStatus('loading')
    setResults([])
    setOpen(false)
    setActiveIndex(undefined)
    try {
      const next = await onSearch(searchedQuery)
      if (sequence !== searchSequence.current) return
      setResults(next)
      setOpen(next.length > 0)
      setStatus(next.length ? 'idle' : 'empty')
    } catch {
      if (sequence !== searchSequence.current) return
      setStatus('error')
    }
  }

  function changeQuery(next: string) {
    searchSequence.current += 1
    setQuery(next)
    setResults([])
    setActiveIndex(undefined)
    setOpen(false)
    setStatus('idle')
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      if (event.key === 'Enter') event.preventDefault()
      return
    }
    if (results.length === 0) return
    if (event.key === 'ArrowDown') {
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
    } else if (event.key === 'Escape') {
      setActiveIndex(undefined)
      setOpen(false)
    }
  }

  useEffect(() => setHydrated(true), [])
  useEffect(() => {
    if (open && activeIndex !== undefined) document.getElementById(`${listboxId}-${results[activeIndex]?.appId}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, listboxId, open, results])
  return <section aria-busy={status === 'loading'} aria-label="게임 검색" className="game-picker stack-small">
    <form className="game-search-form" onSubmit={submit}>
      <Field aria-activedescendant={activeIndex === undefined ? undefined : `${listboxId}-${results[activeIndex]!.appId}`} aria-autocomplete="list" aria-controls={open ? listboxId : undefined} aria-expanded={open} disabled={disabled} hint="게임 이름의 일부만 입력해도 찾을 수 있어요. 방향키와 Enter로 결과를 선택할 수 있어요." label="게임 이름" onChange={(event) => changeQuery(event.target.value)} onCompositionEnd={() => { composing.current = false }} onCompositionStart={() => { composing.current = true }} onKeyDown={keyDown} placeholder="예: Stardew Valley" role="combobox" value={query} />
      <Button disabled={disabled || !hydrated || status === 'loading'} type="submit">{status === 'loading' ? '검색 중' : '검색'}</Button>
    </form>
    {status === 'error' ? <p className="field-error" role="alert">게임을 찾지 못했습니다. 잠시 후 다시 검색해 주세요.</p> : null}
    {status === 'empty' ? <p className="support-text" role="status">저장된 게임 목록에서 찾지 못했어요. 다른 이름으로 검색해 보세요.</p> : null}
    {open ? <ul aria-label="검색 결과" className="game-result-list" id={listboxId} role="listbox">{results.map((game, index) => <li key={game.appId}><button aria-selected={index === activeIndex} className="game-result" disabled={disabled} id={`${listboxId}-${game.appId}`} onClick={() => select(game)} role="option" type="button"><GameCover game={game} /><span><strong>{game.name ?? '이름 없는 게임'}</strong></span></button></li>)}</ul> : null}
  </section>
}
