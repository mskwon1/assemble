import { rememberCreatedOffer } from './dm-nudge'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { GameStoreLink } from '../games/steam-price'
import { GameCover, GamePicker, type GameChoice } from '../games/game-picker'
import { isRecruitmentHourPreset } from '../../modules/events/availability-duration.js'
import { DurationPicker, ParticipantRange } from '../inputs/number-controls'
import { minimumRecruitmentPeople, maximumWebRecruitmentPeople } from '../../modules/events/recruitment-size.js'
import { isDate, toKstDateTime } from '../inputs/date-utils'
import { ChoiceCard, PeriodUnitCards } from '../inputs/choice-card'
import { PeriodPicker } from '../inputs/period-picker'
import { kstPeriodDefaults } from './party-date'
import { gameName, type Party } from './party-ui'
import { maximumEventDescriptionLength, normalizeDescription } from '../../modules/events/description'
import { AppShell, type Viewer } from '../layout/app-shell'
import { Icon } from '../ui/icon'
import { Button } from '../ui/button'
import { Card } from '../ui/card'
import { TextareaField } from '../ui/textarea-field'
import { createRecruitmentEvent, editRecruitmentEvent } from '../../server/events.functions'
import { searchGames } from '../../server/games.functions'

type FormErrors = Partial<Record<'capacity' | 'day' | 'description' | 'durationHours' | 'game' | 'minimum' | 'month' | 'monday', string>>
function commandId(): string { return crypto.randomUUID() }
function selectedGameName(game: GameChoice): string {
  const original = gameName(game)
  return game.localizedName && game.localizedName !== original ? `${game.localizedName} (${original})` : original
}
function mondayIsValid(value: string, minimum: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < minimum) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return date.getUTCDay() === 1 && date.toISOString().slice(0, 10) === value
}

type EditableParty = Pick<Party, 'id' | 'game' | 'recruitmentMode' | 'period' | 'durationMinutes' | 'minimum' | 'capacity' | 'description' | 'participantCount'> & { readonly editVersion: string; readonly shareDescription: boolean }

export function RecruitmentForm({ defaults, initialGame, viewer, editing }: {
  defaults: ReturnType<typeof kstPeriodDefaults>; initialGame?: GameChoice; viewer: Viewer; editing?: EditableParty
}) {
  // Keep the revision paired with the values that were loaded into this form.
  const [original] = useState(editing)
  const originalDate = original && original.period.kind !== 'undecided' ? toKstDateTime(original.period.startsAt).slice(0, 10) : undefined
  const [legacySize, setLegacySize] = useState(Boolean(original && (original.minimum < minimumRecruitmentPeople || original.capacity > maximumWebRecruitmentPeople)))
  const navigate = useNavigate()
  const router = useRouter()
  const identifier = useRef<string | undefined>(undefined)
  const [hydrated, setHydrated] = useState(false)
  const [selected, setSelected] = useState<GameChoice | undefined>(original?.game ?? initialGame)
  const [recruitmentMode, setRecruitmentMode] = useState<'open' | 'invite'>(original?.recruitmentMode ?? 'open')
  const [periodKind, setPeriodKind] = useState<'undecided' | 'day' | 'week' | 'month'>(original?.period.kind ?? 'undecided')
  const [dayValue, setDayValue] = useState(original?.period.kind === 'day' ? originalDate! : defaults.today)
  const [weekValue, setWeekValue] = useState(original?.period.kind === 'week' ? originalDate! : defaults.monday)
  const [monthValue, setMonthValue] = useState(original?.period.kind === 'month' ? originalDate!.slice(0, 7) : `${defaults.year}-${String(defaults.month).padStart(2, '0')}`)
  const [minimum, setMinimum] = useState(original?.minimum ?? 2)
  const [capacity, setCapacity] = useState(original?.capacity ?? 4)
  const [durationHours, setDurationHours] = useState(original ? original.durationMinutes / 60 : 2)
  const [description, setDescription] = useState(original?.description ?? '')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string>()
  const [errors, setErrors] = useState<FormErrors>({})
  const descriptionLength = Array.from(description).length
  useEffect(() => setHydrated(true), [])
  useEffect(() => { if (!original) setSelected(initialGame) }, [initialGame, original])

  function changed(): void { identifier.current = undefined; setMessage(undefined) }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const nextMinimum = legacySize ? minimum : Number(values.get('minimum'))
    const nextCapacity = legacySize ? capacity : Number(values.get('capacity'))
    const nextDurationHours = Number(values.get('durationHours'))
    const monday = weekValue
    const [year = Number.NaN, month = Number.NaN] = monthValue.split('-').map(Number)
    const next: FormErrors = {}
    if (!selected) next.game = '모집에 사용할 게임을 선택하십시오.'
    if (!legacySize && (!Number.isInteger(nextMinimum) || nextMinimum < minimumRecruitmentPeople)) next.minimum = `최소 인원은 ${minimumRecruitmentPeople}명 이상으로 선택하십시오.`
    if (!legacySize && (!Number.isInteger(nextCapacity) || nextCapacity < minimumRecruitmentPeople || nextCapacity > maximumWebRecruitmentPeople)) next.capacity = `최대 인원은 ${minimumRecruitmentPeople}~${maximumWebRecruitmentPeople}명으로 선택하십시오.`
    else if (Number.isInteger(nextMinimum) && nextCapacity < nextMinimum) next.capacity = '최대 인원은 최소 인원보다 적을 수 없습니다.'
    if (original && nextCapacity < original.participantCount) next.capacity = '최대 인원은 현재 참가 인원보다 작을 수 없습니다.'
    if (original?.durationMinutes !== nextDurationHours * 60 && !isRecruitmentHourPreset(nextDurationHours)) next.durationHours = '플레이 시간을 선택하십시오.'
    let normalizedDescription: string | null = null
    try { normalizedDescription = normalizeDescription(description) } catch { next.description = `모집 설명은 ${maximumEventDescriptionLength}자 이내의 일반 텍스트로 입력하십시오.` }
    const originalPeriod = original?.period.kind === periodKind && originalDate === (periodKind === 'month' ? monthValue + '-01' : periodKind === 'week' ? monday : dayValue)
    if (!originalPeriod && periodKind === 'day' && (!isDate(dayValue) || dayValue < defaults.today)) next.day = '오늘 또는 이후의 날짜를 선택하십시오.'
    if (!originalPeriod && periodKind === 'week' && !mondayIsValid(monday, defaults.monday)) next.monday = `이번 주 또는 이후의 월요일을 선택하십시오. 기준일은 ${defaults.monday}입니다.`
    if (!originalPeriod && periodKind === 'month') {
      if (!Number.isInteger(year) || !Number.isInteger(month) || year < defaults.year || (year === defaults.year && month < defaults.month)) next.month = '이번 달 또는 이후 월을 선택하십시오.'
    }
    setErrors(next)
    if (Object.keys(next).length) return
    identifier.current ??= commandId()
    setPending(true); setMessage(undefined)
    const period = periodKind === 'undecided' ? { kind: 'undecided' as const } : periodKind === 'day' ? { kind: 'day' as const, date: dayValue } : periodKind === 'week' ? { kind: 'week' as const, monday } : { kind: 'month' as const, year, month }
    try {
      const fields = { commandId: identifier.current, gameAppId: selected!.appId, recruitmentMode, minimum: nextMinimum, capacity: nextCapacity, durationMinutes: nextDurationHours * 60, period, description: normalizedDescription }
      const result = original
        ? await editRecruitmentEvent({ data: { ...fields, eventId: original.id, expectedVersion: original.editVersion } })
        : await createRecruitmentEvent({ data: fields })
      if (!result.ok) { setMessage(result.message); return }
      if (!original && result.value.dmNudge) rememberCreatedOffer(viewer.id, result.value.eventId)
      if (original) router.clearCache({ filter: match => match.routeId === '/parties/$eventId' || match.routeId === '/' || match.routeId === '/me/parties' })
      await navigate({ to: '/parties/$eventId', params: { eventId: result.value.eventId } })
    } catch { setMessage('네트워크 연결을 확인한 뒤 다시 시도하십시오. 같은 요청으로 다시 시도합니다.') } finally { setPending(false) }
  }

  const selectedName = selected ? selectedGameName(selected) : ''
  return <AppShell viewer={viewer}>
    <main className="page stack party-create-page">
      <h1 className="page-title">{original ? '모집 수정' : '모집 만들기'}</h1>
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
        <form className="party-create-fields" noValidate onSubmit={submit}>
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
              <PeriodUnitCards group="periodKind" value={periodKind} onChange={kind => { setPeriodKind(kind); changed() }} />
            </div>
            {periodKind === 'day' && <PeriodPicker disabled={pending} error={errors.day} kind="day" min={defaults.today} onChange={value => { setDayValue(value); setErrors(current => ({ ...current, day: undefined })); changed() }} value={dayValue} />}
            {periodKind === 'week' && <PeriodPicker disabled={pending} error={errors.monday} kind="week" label="플레이 주" min={defaults.monday} onChange={value => { setWeekValue(value); setErrors(current => ({ ...current, monday: undefined })); changed() }} value={weekValue} />}
            {periodKind === 'month' && <PeriodPicker disabled={pending} error={errors.month} kind="month" label="플레이 월" min={`${defaults.year}-${String(defaults.month).padStart(2, '0')}-01`} onChange={value => { setMonthValue(value); setErrors(current => ({ ...current, month: undefined })); changed() }} value={monthValue} />}
          </fieldset>
          {legacySize ? <section className="stack-small"><strong>희망 인원</strong><span>{minimum}~{capacity}명</span>
            {original && original.participantCount <= maximumWebRecruitmentPeople && <Button disabled={pending} variant="secondary" onClick={() => { setLegacySize(false); setMinimum(Math.max(minimumRecruitmentPeople, Math.min(minimum, maximumWebRecruitmentPeople))); setCapacity(Math.min(maximumWebRecruitmentPeople, Math.max(minimumRecruitmentPeople, capacity))); changed() }}>인원 변경</Button>}
          </section> : <ParticipantRange disabled={pending} error={errors.minimum ?? errors.capacity} minimum={minimum} capacity={capacity} onChange={(low, high) => { setMinimum(low); setCapacity(high); changed() }} />}
          <DurationPicker originalHours={original && original.durationMinutes / 60} disabled={pending} error={errors.durationHours} value={durationHours} onChange={value => { setDurationHours(value); changed() }} />
          <TextareaField disabled={pending} error={errors.description} hint={`${descriptionLength}/${maximumEventDescriptionLength}자${!original || original.shareDescription ? ' · 지정 Discord 채널에 공개됩니다.' : ''}`} label="모집 설명 (선택)" onChange={event => { setDescription(event.target.value); changed(); setErrors(current => ({ ...current, description: undefined })) }} placeholder="오세요 오세요 다 오세요" rows={4} value={description} />
          {Object.values(errors).some(Boolean) && <p className="field-error" role="alert">입력한 내용을 확인하십시오.</p>}
          {message && <p className="field-error" role="alert">{message}</p>}
          {original && capacity !== original.capacity && capacity === original.participantCount && <p className="field-help">현재 참가 인원과 정원이 같습니다. 저장하면 모집이 마감됩니다.</p>}
          {original && message && <Button variant="secondary" onClick={() => window.location.reload()}>최신 내용 불러오기</Button>}
          <div className="form-actions">
            <Link className="button button-secondary" to={original ? '/parties/$eventId' : '/'} params={{ eventId: original?.id ?? '' }}>취소</Link>
            <Button disabled={!hydrated || pending} type="submit">{original ? (pending ? '저장 중' : '변경 저장') : (pending ? '만드는 중' : '모집 만들기')}</Button>
          </div>
        </form>
      </Card>
    </main>
  </AppShell>
}
