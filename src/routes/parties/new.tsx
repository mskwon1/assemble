import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { GamePicker, type GameChoice } from '../../components/games/game-picker'
import { kstPeriodDefaults } from '../../components/parties/party-date'
import { gameName } from '../../components/parties/party-ui'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { Field } from '../../components/ui/field'
import { createRecruitmentEvent } from '../../server/events.functions'
import { searchGames } from '../../server/games.functions'
import { getViewer } from '../../server/identity.functions'

type FormErrors = Partial<Record<'capacity' | 'durationMinutes' | 'game' | 'minimum' | 'month' | 'monday' | 'year', string>>

export const Route = createFileRoute('/parties/new')({
  loader: async (): Promise<{ readonly defaults: ReturnType<typeof kstPeriodDefaults>; readonly viewer: Viewer }> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/parties/new' } })
    return { defaults: kstPeriodDefaults(new Date()), viewer }
  },
  component: NewParty,
})

function commandId(): string { return crypto.randomUUID() }
function mondayIsValid(value: string, minimum: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < minimum) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return date.toISOString().slice(0, 10) === value && date.getUTCDay() === 1
}

function NewParty() {
  const { defaults, viewer } = Route.useLoaderData()
  const navigate = useNavigate()
  const identifier = useRef<string | undefined>(undefined)
  const [hydrated, setHydrated] = useState(false)
  const [selected, setSelected] = useState<GameChoice>()
  const [periodKind, setPeriodKind] = useState<'week' | 'month'>('week')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string>()
  const [errors, setErrors] = useState<FormErrors>({})
  useEffect(() => setHydrated(true), [])

  function changed(): void { identifier.current = undefined; setMessage(undefined) }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const minimum = Number(values.get('minimum'))
    const capacity = Number(values.get('capacity'))
    const durationMinutes = Number(values.get('durationMinutes'))
    const monday = String(values.get('monday') ?? '')
    const year = Number(values.get('year'))
    const month = Number(values.get('month'))
    const next: FormErrors = {}
    if (!selected) next.game = '모집에 사용할 게임을 선택해 주세요.'
    if (!Number.isInteger(minimum) || minimum < 1) next.minimum = '최소 인원은 1명 이상으로 입력해 주세요.'
    if (!Number.isInteger(capacity) || capacity < 1) next.capacity = '최대 인원은 1명 이상으로 입력해 주세요.'
    else if (Number.isInteger(minimum) && capacity < minimum) next.capacity = '최대 인원은 최소 인원보다 적을 수 없어요.'
    if (!Number.isInteger(durationMinutes) || durationMinutes < 30 || durationMinutes % 30 !== 0) next.durationMinutes = '플레이 시간은 30분 단위로 입력해 주세요.'
    if (periodKind === 'week' && !mondayIsValid(monday, defaults.monday)) next.monday = `이번 주 또는 이후의 월요일을 선택해 주세요. 기준일은 ${defaults.monday}입니다.`
    if (periodKind === 'month') {
      if (!Number.isInteger(year) || year < defaults.year) next.year = '올해 또는 이후 연도를 입력해 주세요.'
      if (!Number.isInteger(month) || month < 1 || month > 12 || (year === defaults.year && month < defaults.month)) next.month = '이번 달 또는 이후 월을 입력해 주세요.'
    }
    setErrors(next)
    if (Object.keys(next).length) return
    identifier.current ??= commandId()
    setPending(true); setMessage(undefined)
    const period = periodKind === 'week' ? { kind: 'week' as const, monday } : { kind: 'month' as const, year, month }
    try {
      const result = await createRecruitmentEvent({ data: { commandId: identifier.current, gameAppId: selected!.appId, minimum, capacity, durationMinutes, period } })
      if (!result.ok) { setMessage(result.message); return }
      await navigate({ to: '/parties/$eventId', params: { eventId: result.value.eventId } })
    } catch { setMessage('네트워크 연결을 확인한 뒤 다시 시도해 주세요. 같은 요청으로 다시 시도합니다.') } finally { setPending(false) }
  }

  return <AppShell viewer={viewer}><main className="page stack party-create-page"><header className="stack-small"><p className="eyebrow">새 게임 약속</p><h1 className="page-title">모집 만들기</h1><p className="support-text">방장도 인원에 포함됩니다. 모집을 마감하면 모두에게 가능한 시간 입력을 요청해요.</p></header><Card className="stack"><section className="stack-small" aria-labelledby="game-choice-title"><h2 className="section-title" id="game-choice-title">게임 선택</h2><GamePicker onSearch={(query) => searchGames({ data: { query } })} onSelect={(game) => { setSelected(game); changed(); setErrors((current) => ({ ...current, game: undefined })) }} />{errors.game ? <p className="field-error" role="alert">{errors.game}</p> : null}{selected ? <p className="game-choice" role="status">선택한 게임: <strong>{gameName(selected)}</strong></p> : null}</section><form className="stack" onSubmit={submit}><fieldset className="party-fieldset"><legend>모집 기간</legend><div className="segment-control"><label><input checked={periodKind === 'week'} name="periodKind" onChange={() => { setPeriodKind('week'); changed() }} type="radio" value="week" /> 주 단위</label><label><input checked={periodKind === 'month'} name="periodKind" onChange={() => { setPeriodKind('month'); changed() }} type="radio" value="month" /> 월 단위</label></div>{periodKind === 'week' ? <Field defaultValue={defaults.monday} error={errors.monday} hint="월요일을 선택하면 그 주 일요일까지 모집 기간으로 사용합니다." label="시작 월요일" min={defaults.monday} name="monday" onChange={changed} required type="date" /> : <div className="field-grid"><Field defaultValue={defaults.year} error={errors.year} label="연도" min={defaults.year} name="year" onChange={changed} required type="number" /><Field defaultValue={defaults.month} error={errors.month} label="월" max="12" min="1" name="month" onChange={changed} required type="number" /></div>}</fieldset><fieldset className="party-fieldset"><legend>인원과 플레이 시간</legend><div className="field-grid"><Field defaultValue="2" error={errors.minimum} label="희망 최소 인원" min="1" name="minimum" onChange={changed} required type="number" /><Field defaultValue="4" error={errors.capacity} label="최대 인원" min="1" name="capacity" onChange={changed} required type="number" /></div><Field defaultValue="120" error={errors.durationMinutes} hint="30분 단위로 입력해 주세요." label="필요한 플레이 시간(분)" min="30" name="durationMinutes" onChange={changed} required step="30" type="number" /></fieldset>{Object.keys(errors).length ? <p className="field-error" role="alert">입력한 내용을 확인해 주세요.</p> : null}{message ? <p className="field-error" role="alert">{message}{message.includes('Discord') ? <> <Link to="/settings">Discord 수신 설정 확인</Link></> : null}</p> : null}<div className="form-actions"><Link className="button button-secondary" to="/">취소</Link><Button disabled={!hydrated || pending} type="submit">{pending ? '만드는 중' : '모집 만들기'}</Button></div></form></Card></main></AppShell>
}
