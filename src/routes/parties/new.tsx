import { isCatalogGameId } from '../../modules/games/catalog-id.js'
import { rememberCreatedOffer } from '../../components/parties/dm-nudge'
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { GameStoreLink } from '../../components/games/steam-price'
import { GameCover, GamePicker, type GameChoice } from '../../components/games/game-picker'
import { DurationPicker, isRecruitmentHourPreset, ParticipantRange } from '../../components/inputs/number-controls'
import { minimumRecruitmentPeople, maximumWebRecruitmentPeople } from '../../modules/events/recruitment-size.js'
import { isDate } from '../../components/inputs/date-utils'
import { PeriodPicker } from '../../components/inputs/period-picker'
import { kstPeriodDefaults } from '../../components/parties/party-date'
import { gameName } from '../../components/parties/party-ui'
import { maximumEventDescriptionLength, normalizeDescription } from '../../modules/events/description'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { Icon, type IconName } from '../../components/ui/icon'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { TextareaField } from '../../components/ui/textarea-field'
import { createRecruitmentEvent } from '../../server/events.functions'
import { searchGames } from '../../server/games.functions'
import { getViewer } from '../../server/identity.functions'
import { getInterestGame } from '../../server/game-interests.functions'

type FormErrors = Partial<Record<'capacity' | 'day' | 'description' | 'durationHours' | 'game' | 'minimum' | 'month' | 'monday', string>>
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

function commandId(): string { return crypto.randomUUID() }
function selectedGameName(game: GameChoice): string {
  const original = gameName(game)
  return game.localizedName && game.localizedName !== original ? `${game.localizedName} (${original})` : original
}
function mondayIsValid(value: string, minimum: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < minimum) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return date.toISOString().slice(0, 10) === value && date.getUTCDay() === 1
}

function ChoiceCard({ group, label, description, icon, value, checked, onSelect }: {
  readonly group: string
  readonly label: string
  readonly description: string
  readonly icon: IconName
  readonly value: string
  readonly checked: boolean
  readonly onSelect: () => void
}) {
  const id = `${group}-${value}`
  return <label className="party-option">
    <input type="radio" name={group} value={value} checked={checked} onChange={onSelect}
      aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} />
    <Icon name={icon} size={21} />
    <span className="party-option__text">
      <strong id={`${id}-title`}>{label}</strong>
      <span id={`${id}-description`}>{description}</span>
    </span>
    <span className="party-option__check" aria-hidden="true">{checked && <Icon name="check" size={14} viewBox="0 -0.5 24 24" />}</span>
  </label>
}

function NewParty() {
  const { defaults, initialGame, viewer } = Route.useLoaderData()
  const navigate = useNavigate()
  const identifier = useRef<string | undefined>(undefined)
  const [hydrated, setHydrated] = useState(false)
  const [selected, setSelected] = useState<GameChoice | undefined>(initialGame)
  const [recruitmentMode, setRecruitmentMode] = useState<'open' | 'invite'>('open')
  const [periodKind, setPeriodKind] = useState<'undecided' | 'day' | 'week' | 'month'>('undecided')
  const [dayValue, setDayValue] = useState(defaults.today)
  const [weekValue, setWeekValue] = useState(defaults.monday)
  const [monthValue, setMonthValue] = useState(`${defaults.year}-${String(defaults.month).padStart(2, '0')}`)
  const [minimum, setMinimum] = useState(2)
  const [capacity, setCapacity] = useState(4)
  const [durationHours, setDurationHours] = useState(2)
  const [description, setDescription] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string>()
  const [errors, setErrors] = useState<FormErrors>({})
  const descriptionLength = Array.from(description).length
  useEffect(() => setHydrated(true), [])
  useEffect(() => setSelected(initialGame), [initialGame])

  function changed(): void { identifier.current = undefined; setMessage(undefined) }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const nextMinimum = Number(values.get('minimum'))
    const nextCapacity = Number(values.get('capacity'))
    const nextDurationHours = Number(values.get('durationHours'))
    const monday = weekValue
    const [year = Number.NaN, month = Number.NaN] = monthValue.split('-').map(Number)
    const next: FormErrors = {}
    if (!selected) next.game = '모집에 사용할 게임을 선택하십시오.'
    if (!Number.isInteger(nextMinimum) || nextMinimum < minimumRecruitmentPeople) next.minimum = `최소 인원은 ${minimumRecruitmentPeople}명 이상으로 선택하십시오.`
    if (!Number.isInteger(nextCapacity) || nextCapacity < minimumRecruitmentPeople || nextCapacity > maximumWebRecruitmentPeople) next.capacity = `최대 인원은 ${minimumRecruitmentPeople}~${maximumWebRecruitmentPeople}명으로 선택하십시오.`
    else if (Number.isInteger(nextMinimum) && nextCapacity < nextMinimum) next.capacity = '최대 인원은 최소 인원보다 적을 수 없습니다.'
    if (!isRecruitmentHourPreset(nextDurationHours)) next.durationHours = '플레이 시간을 선택하십시오.'
    let normalizedDescription: string | null = null
    try { normalizedDescription = normalizeDescription(description) } catch { next.description = `모집 설명은 ${maximumEventDescriptionLength}자 이내의 일반 텍스트로 입력하십시오.` }
    if (periodKind === 'day' && (!isDate(dayValue) || dayValue < defaults.today)) next.day = '오늘 또는 이후의 날짜를 선택하십시오.'
    if (periodKind === 'week' && !mondayIsValid(monday, defaults.monday)) next.monday = `이번 주 또는 이후의 월요일을 선택하십시오. 기준일은 ${defaults.monday}입니다.`
    if (periodKind === 'month') {
      if (!Number.isInteger(year) || !Number.isInteger(month) || year < defaults.year || (year === defaults.year && month < defaults.month)) next.month = '이번 달 또는 이후 월을 선택하십시오.'
    }
    setErrors(next)
    if (Object.keys(next).length) return
    identifier.current ??= commandId()
    setPending(true); setMessage(undefined)
    const period = periodKind === 'undecided' ? { kind: 'undecided' as const } : periodKind === 'day' ? { kind: 'day' as const, date: dayValue } : periodKind === 'week' ? { kind: 'week' as const, monday } : { kind: 'month' as const, year, month }
    try {
      const result = await createRecruitmentEvent({ data: { commandId: identifier.current, gameAppId: selected!.appId, recruitmentMode, minimum: nextMinimum, capacity: nextCapacity, durationMinutes: nextDurationHours * 60, period, description: normalizedDescription } })
      if (!result.ok) { setMessage(result.message); return }
      if (result.value.dmNudge) rememberCreatedOffer(viewer.id, result.value.eventId)
      await navigate({ to: '/parties/$eventId', params: { eventId: result.value.eventId } })
    } catch { setMessage('네트워크 연결을 확인한 뒤 다시 시도하십시오. 같은 요청으로 다시 시도합니다.') } finally { setPending(false) }
  }

  const selectedName = selected ? selectedGameName(selected) : ''
  return <AppShell viewer={viewer}>
    <main className="page stack party-create-page">
      <h1 className="page-title">모집 만들기</h1>
      <Card className="stack">
        <section className="stack-small" aria-labelledby="game-choice-title">
          <h2 className="section-title" id="game-choice-title">게임 선택</h2>
          <GamePicker disabled={pending} onSearch={(query, after) => searchGames({ data: { query, after } })}
            onSelect={game => { setSelected(game); changed(); setErrors(current => ({ ...current, game: undefined })) }} />
          {errors.game && <p className="field-error" role="alert">{errors.game}</p>}
          {selected && <section className="game-choice" aria-label="선택한 게임">
            <GameCover game={selected} />
            <div className="game-choice__body">
              <span className="game-choice__label"><Icon name="check" size={14} />선택한 게임</span>
              <div className="game-choice__title">
                <strong role="status">{selectedName}</strong>
                <GameStoreLink appId={selected.appId} name={selectedName} officialUrl={selected.officialUrl} />
              </div>
            </div>
          </section>}
        </section>
        <form className="party-create-fields" onSubmit={submit}>
          <fieldset className="party-choice-group" disabled={pending}>
            <legend>모집 방식</legend>
            <div className="party-options party-options--mode">
              <ChoiceCard group="recruitmentMode" value="open" icon="people" label="자유 모집" description="서버 회원 누구나 참가" checked={recruitmentMode === 'open'} onSelect={() => { setRecruitmentMode('open'); changed() }} />
              <ChoiceCard group="recruitmentMode" value="invite" icon="invite" label="초대 모집" description="모두 볼 수 있고 초대한 회원만 참가" checked={recruitmentMode === 'invite'} onSelect={() => { setRecruitmentMode('invite'); changed() }} />
            </div>
          </fieldset>
          <fieldset className="party-choice-group" disabled={pending}>
            <legend>플레이 기간</legend>
            <div className="party-options party-options--period">
              <ChoiceCard group="periodKind" value="undecided" icon="clock" label="일정 미정" description="참가자를 모은 뒤 결정" checked={periodKind === 'undecided'} onSelect={() => { setPeriodKind('undecided'); changed() }} />
              <ChoiceCard group="periodKind" value="day" icon="calendar" label="일 단위" description="고른 하루 안에서 조율" checked={periodKind === 'day'} onSelect={() => { setPeriodKind('day'); changed() }} />
              <ChoiceCard group="periodKind" value="week" icon="calendar" label="주 단위" description="선택한 주 안에서 조율" checked={periodKind === 'week'} onSelect={() => { setPeriodKind('week'); changed() }} />
              <ChoiceCard group="periodKind" value="month" icon="calendar" label="월 단위" description="선택한 달 안에서 조율" checked={periodKind === 'month'} onSelect={() => { setPeriodKind('month'); changed() }} />
            </div>
            {periodKind === 'day' && <PeriodPicker disabled={pending} error={errors.day} kind="day" min={defaults.today} onChange={value => { setDayValue(value); changed() }} value={dayValue} />}
            {periodKind === 'week' && <PeriodPicker disabled={pending} error={errors.monday} kind="week" label="플레이 주" min={defaults.monday} onChange={value => { setWeekValue(value); changed() }} value={weekValue} />}
            {periodKind === 'month' && <PeriodPicker disabled={pending} error={errors.month} kind="month" label="플레이 월" min={`${defaults.year}-${String(defaults.month).padStart(2, '0')}-01`} onChange={value => { setMonthValue(value); changed() }} value={monthValue} />}
          </fieldset>
          <ParticipantRange disabled={pending} error={errors.minimum ?? errors.capacity} minimum={minimum} capacity={capacity} onChange={(low, high) => { setMinimum(low); setCapacity(high); changed() }} />
          <DurationPicker disabled={pending} error={errors.durationHours} value={durationHours} onChange={value => { setDurationHours(value); changed() }} />
          <TextareaField disabled={pending} error={errors.description} hint={`${descriptionLength}/${maximumEventDescriptionLength}자 · 줄바꿈 가능`} label="모집 설명 (선택)" onChange={event => { setDescription(event.target.value); changed(); setErrors(current => ({ ...current, description: undefined })) }} placeholder="오세요 오세요 다 오세요" rows={4} value={description} />
          {Object.values(errors).some(Boolean) && <p className="field-error" role="alert">입력한 내용을 확인하십시오.</p>}
          {message && <p className="field-error" role="alert">{message}</p>}
          <div className="form-actions">
            <Link className="button button-secondary" to="/">취소</Link>
            <Button disabled={!hydrated || pending} type="submit">{pending ? '만드는 중' : '모집 만들기'}</Button>
          </div>
        </form>
      </Card>
    </main>
  </AppShell>
}
