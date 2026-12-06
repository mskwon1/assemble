import { clearSavedTabDraft, readTabDraft, writeTabDraft, type TabDraft } from '../components/scheduling/tab-draft'
import { normalizeRanges } from '../components/scheduling/paint-ranges'
import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import {
  AvailabilityEditor,
  fromKstDateTime,
  toKstDateTime,
  type AvailabilityRange,
} from '../components/scheduling/availability-editor'
import { SubmissionRoster } from '../components/scheduling/submission-roster'
import { CommonWeek, ProposedTime } from '../components/scheduling/common-week'
import { DeadlinePicker } from '../components/inputs/deadline-picker'
import { isDate, mondayFor } from '../components/inputs/date-utils'
import type { EventPeriodInput } from '../modules/events/period'
import { PeriodPicker } from '../components/inputs/period-picker'
import { AppShell, PartyBackLink, type Viewer } from '../components/layout/app-shell'
import { Button } from '../components/ui/button'
import { Icon } from '../components/ui/icon'
import { Card } from '../components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../components/ui/dialog'
import { cancelRecruitmentEvent } from '../server/events.functions'
import { getViewer } from '../server/identity.functions'
import {
  getAvailabilityView,
  saveAvailability,
  submitAvailability,
  updateAvailabilityDeadline,
  updateAvailabilityPeriod,
} from '../server/availability.functions'
import { proposeSchedule } from '../server/proposals.functions'
import { durationLabel, hasSufficientAvailabilityDuration } from '../modules/events/availability-duration'

function playDateLabel(isoDate: string, previous = '') {
  const [year, month, day] = isoDate.split('-')
  if (isoDate.slice(0, 7) === previous.slice(0, 7)) return `${Number(day)}일`
  const yearLabel = year === previous.slice(0, 4) ? '' : `${year}년 `
  return `${yearLabel}${Number(month)}월 ${Number(day)}일`
}

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type ServerView =
  Awaited<ReturnType<typeof getAvailabilityView>> extends
    { readonly ok: true; readonly value: infer Value } | { readonly ok: false }
    ? Value
    : never
type View =
  | NonNullable<ServerView>
  | {
      readonly status: 'unavailable' | 'load-failure'
      readonly eventId: string
    }
type Current = Extract<NonNullable<ServerView>, { readonly status: 'current' }>
type Pending = 'save' | 'submit' | 'deadline' | 'period' | 'cancel' | 'propose' | 'refresh' | undefined

export const Route = createFileRoute('/parties_/$eventId/availability')({
  validateSearch: (search: Record<string, unknown>) => ({
    roundId: typeof search.roundId === 'string' ? search.roundId : undefined,
  }),
  loader: async ({
    location,
    params,
  }): Promise<{
    readonly requestedRoundId?: string
    readonly viewer: Viewer
    readonly view: View
  }> => {
    const rawRoundId =
      new URLSearchParams(location.searchStr).get('roundId') ?? undefined
    const viewer = await getViewer()
    const target = `/parties/${params.eventId}/availability${rawRoundId ? `?roundId=${encodeURIComponent(rawRoundId)}` : ''}`
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: target } })
    if (
      !uuid.test(params.eventId) ||
      (rawRoundId !== undefined && !uuid.test(rawRoundId))
    )
      return {
        requestedRoundId: rawRoundId,
        viewer,
        view: { eventId: params.eventId, status: 'unavailable' },
      }
    try {
      const result = await getAvailabilityView({
        data: {
          eventId: params.eventId,
          ...(rawRoundId ? { roundId: rawRoundId } : {}),
        },
      })
      return {
        requestedRoundId: rawRoundId,
        viewer,
        view: result.ok
          ? (result.value ?? { eventId: params.eventId, status: 'unavailable' })
          : { eventId: params.eventId, status: 'load-failure' },
      }
    } catch {
      return {
        requestedRoundId: rawRoundId,
        viewer,
        view: { eventId: params.eventId, status: 'load-failure' },
      }
    }
  },
  component: AvailabilityPage,
})

function sameRanges(
  a: readonly AvailabilityRange[],
  b: readonly AvailabilityRange[],
) {
  return (
    JSON.stringify(normalizeRanges(a)) === JSON.stringify(normalizeRanges(b))
  )
}
function isCurrent(view: View): view is Current {
  return view.status === 'current'
}
function isKstMonday(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    date.getUTCDay() === 1
  )
}

function AvailabilityPage() {
  const loaded = Route.useLoaderData()
  return <AvailabilitySession key={`${loaded.viewer.id}:${loaded.view.eventId}`} loaded={loaded} />
}

function AvailabilitySession({ loaded }: { loaded: ReturnType<typeof Route.useLoaderData> }) {
  const navigate = useNavigate()
  const [view, setView] = useState<View>(loaded.view)
  const [lastDraft, setLastDraft] = useState<{ key: string; draft: TabDraft }>()
  const refreshVersion = useRef(0)
  useEffect(() => {
    setView(loaded.view)
    return () => { refreshVersion.current++ }
  }, [loaded.view, loaded.requestedRoundId])
  const refresh = async (eventId: string, roundId?: string) => {
    if (!uuid.test(eventId) || (roundId !== undefined && !uuid.test(roundId)))
      return false
    const version = ++refreshVersion.current
    try {
      const result = await getAvailabilityView({
        data: { eventId, ...(roundId ? { roundId } : {}) },
      })
      if (!result.ok || refreshVersion.current !== version) return false
      setView(result.value ?? { eventId, status: 'unavailable' })
      return true
    } catch {
      return false
    }
  }
  const moveToRound = async (eventId: string, roundId: string) => {
    if (!(await refresh(eventId, roundId))) return false
    await navigate({
      params: { eventId },
      replace: true,
      search: { roundId },
      to: '/parties/$eventId/availability',
    })
    return true
  }
  const retainedDrafts = lastDraft?.draft.ranges ?? []
  if (view.status === 'load-failure')
    return (
      <StatePanel
        description="작성 중인 입력은 이 브라우저에 남아 있습니다. 연결을 확인한 뒤 다시 시도하십시오."
        drafts={retainedDrafts}
        onRetry={() => refresh(loaded.view.eventId, loaded.requestedRoundId)}
        title="최신 상태를 불러오지 못했습니다"
        viewer={loaded.viewer}
      />
    )
  if (view.status === 'unavailable')
    return (
      <StatePanel
        description="주소가 잘못되었거나 더 이상 사용할 수 없는 회차입니다."
        drafts={retainedDrafts}
        eventId={view.eventId}
        title="시간 입력 회차를 찾을 수 없습니다"
        viewer={loaded.viewer}
      />
    )
  if (view.status === 'stale')
    return (
      <StatePanel
        description="이전 회차의 초안은 자동으로 제출되지 않았습니다."
        drafts={retainedDrafts}
        eventId={view.eventId}
        roundId={view.currentRoundId}
        title="새 시간 입력 회차가 있습니다"
        viewer={loaded.viewer}
      />
    )
  if (view.status === 'forbidden')
    return (
      <StatePanel
        description="현재 참가자만 가능한 시간을 입력할 수 있습니다."
        drafts={retainedDrafts}
        eventId={view.eventId}
        title="시간 입력 권한이 없습니다"
        viewer={loaded.viewer}
      />
    )
  if (!isCurrent(view)) return null
  const draftKey = `assemble:availability:${loaded.viewer.id}:${view.eventId}:${view.roundId}:${view.participationId}`
  return (
    <CurrentAvailability
      initialDraft={lastDraft?.key === draftKey ? lastDraft.draft : undefined}
      draftKey={draftKey}
      keepDraft={draft => setLastDraft(draft ? { key: draftKey, draft } : undefined)}
      key={draftKey}
      onMoveToRound={moveToRound}
      onRefresh={refresh}
      view={view}
      viewer={loaded.viewer}
    />
  )
}

function StatePanel({
  description,
  drafts,
  eventId,
  onRetry,
  roundId,
  title,
  viewer,
}: {
  readonly description: string
  readonly drafts: readonly AvailabilityRange[]
  readonly eventId?: string
  readonly onRetry?: () => Promise<boolean>
  readonly roundId?: string
  readonly title: string
  readonly viewer: Viewer
}) {
  const [pending, setPending] = useState(false)
  return (
    <AppShell showNavigation={false} viewer={viewer}>
      <main className="page stack">
        <Card className="state-panel state-panel-error">
          <h1 className="page-title">{title}</h1>
          <p className="support-text">{description}</p>
          {drafts.length > 0 ? (
            <section aria-label="복구할 초안" className="stack-small">
              <h2 className="section-title">복구할 초안</h2>
              <p className="support-text">
                이 브라우저에 남아 있는 이전 회차 초안입니다. 새 회차에는
                자동으로 제출되지 않습니다.
              </p>
              <ul className="common-window-list">
                {normalizeRanges(drafts).map((range) => (
                  <li key={`${range.startAt}-${range.endAt}`}>
                    {toKstDateTime(range.startAt).replace('T', ' ')}–
                    {toKstDateTime(range.endAt).replace('T', ' ')}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {onRetry ? (
            <Button
              disabled={pending}
              onClick={async () => {
                setPending(true)
                await onRetry()
                setPending(false)
              }}
            >
              {pending ? '불러오는 중' : '다시 시도'}
            </Button>
          ) : null}
          {eventId && roundId ? (
            <Link
              className="button button-primary"
              params={{ eventId }}
              search={{ roundId }}
              to="/parties/$eventId/availability"
            >
              현재 회차 열기
            </Link>
          ) : eventId ? (
            <Link
              className="button button-secondary"
              params={{ eventId }}
              to="/parties/$eventId"
            >
              모집으로 돌아가기
            </Link>
          ) : null}
        </Card>
      </main>
    </AppShell>
  )
}

function CurrentAvailability({
  initialDraft,
  draftKey,
  keepDraft,
  onMoveToRound,
  onRefresh,
  view,
  viewer,
}: {
  readonly initialDraft?: TabDraft
  readonly draftKey: string
  readonly keepDraft: (draft?: TabDraft) => void
  readonly onMoveToRound: (eventId: string, roundId: string) => Promise<boolean>
  readonly onRefresh: (eventId: string, roundId?: string) => Promise<boolean>
  readonly view: Current
  readonly viewer: Viewer
}) {
  const navigate = useNavigate()
  const baseline = JSON.stringify([view.draftRanges, view.submittedAt])
  const [draft, setDraft] = useState(view.draftRanges)
  const [hydrated, setHydrated] = useState(false)
  const [availabilityCheckedAt, setAvailabilityCheckedAt] = useState<Date>()
  const [message, setMessage] = useState<{ text: string; ok: boolean }>()
  function showError(text: string) { setMessage({ text, ok: false }) }
  const [pending, setPending] = useState<Pending>()
  const [emptyOpen, setEmptyOpen] = useState(false)
  const [deadlineOpen, setDeadlineOpen] = useState(false)
  const [deadlineConfirm, setDeadlineConfirm] = useState(false)
  const [deadline, setDeadline] = useState(toKstDateTime(view.deadlineAt))
  const [deadlineMinimum, setDeadlineMinimum] = useState<string>()
  const [deadlineError, setDeadlineError] = useState<string>()
  const [periodOpen, setPeriodOpen] = useState(false)
  const [periodConfirm, setPeriodConfirm] = useState(false)
  const [periodKind, setPeriodKind] = useState<'day' | 'week' | 'month'>(
    view.period.kind,
  )
  const [day, setDay] = useState(toKstDateTime(view.period.startsAt).slice(0, 10))
  const [monday, setMonday] = useState(mondayFor(day))
  const [month, setMonth] = useState(
    toKstDateTime(view.period.startsAt).slice(0, 7),
  )
  const [periodError, setPeriodError] = useState<string>()
  const [managementError, setManagementError] = useState<string>()
  const [cancelOpen, setCancelOpen] = useState(false)
  const [proposalStart, setProposalStart] = useState<string>()
  const [personal, setPersonal] = useState(false)
  const [visitedEditor, setVisitedEditor] = useState(false)
  const [proposalError, setProposalError] = useState<string>()
  const [proposalOpen, setProposalOpen] = useState(false)
  const [focusedRange, setFocusedRange] = useState<AvailabilityRange>()
  const attempts = useRef(
    new Map<string, { readonly id: string; readonly signature: string }>(),
  )
  useEffect(() => {
    const restored = initialDraft?.baseline === baseline ? initialDraft : readTabDraft(draftKey, baseline, view.period)
    if (restored && view.actions.canSave) {
      setDraft(restored.ranges)
      setPersonal(true)
      keepDraft(restored)
    }
    setHydrated(true)
    setAvailabilityCheckedAt(new Date())
    setDeadlineMinimum(toKstDateTime(new Date().toISOString()))
  }, [])
  const updateDraft = (ranges: readonly AvailabilityRange[]) => {
    setPersonal(true)
    setMessage(previous => previous?.ok ? undefined : previous)
    attempts.current.delete('save')
    attempts.current.delete('submit')
    setDraft(ranges)
    setAvailabilityCheckedAt(new Date())
    const pendingDraft = sameRanges(ranges, view.draftRanges) ? undefined : { baseline, ranges }
    keepDraft(pendingDraft)
    writeTabDraft(draftKey, pendingDraft)
  }
  const commandId = (kind: string, payload: unknown) => {
    const signature = JSON.stringify(payload)
    const existing = attempts.current.get(kind)
    if (existing?.signature === signature) return existing.id
    const attempt = { id: crypto.randomUUID(), signature }
    attempts.current.set(kind, attempt)
    return attempt.id
  }
  const completeAttempt = (kind: string) => attempts.current.delete(kind)
  const afterSuccess = async (
    kind: string,
    success: string,
    roundId = view.roundId,
  ) => {
    const fresh = await onRefresh(view.eventId, roundId)
    completeAttempt(kind)
    setMessage({ ok: Boolean(fresh), text: fresh ? success : `${success} 최신 화면을 불러오지 못했습니다. 작성 중인 입력은 유지했습니다.` })
  }
  async function mutate(kind: 'save' | 'submit') {
    const ranges = normalizeRanges(draft)
    if (kind === 'submit' && ranges.length > 0) {
      const now = new Date()
      setAvailabilityCheckedAt(now)
      if (!hasSufficientAvailabilityDuration(ranges, view.durationMinutes, now)) {
        return
      }
    }
    const payload = {
      eventId: view.eventId,
      participationId: view.participationId,
      ranges,
      roundId: view.roundId,
    }
    setMessage(undefined)
    setPending(kind)
    try {
      const result =
        kind === 'save'
          ? await saveAvailability({
              data: { ...payload, commandId: commandId(kind, payload) },
            })
          : await submitAvailability({
              data: { ...payload, commandId: commandId(kind, payload) },
            })
      if (!result.ok) showError(result.message)
      else {
        clearSavedTabDraft(draftKey, { baseline, ranges: draft })
        keepDraft(undefined)
        setEmptyOpen(false)
        if (kind === 'submit') setPersonal(false)
        await afterSuccess(
          kind,
          kind === 'save' ? '초안을 저장했습니다.' : '가능한 시간을 제출했습니다.',
        )
      }
    } catch {
      showError('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.')
    } finally {
      setPending(undefined)
    }
  }
  const validDeadline = () => {
    const value = fromKstDateTime(deadline)
    return !value
      ? '한국 시간 날짜와 시간을 모두 입력하십시오.'
      : new Date(value) <= new Date()
        ? '미래의 한국 시간 기한을 입력하십시오.'
        : undefined
  }
  async function changeDeadline() {
    const error = validDeadline()
    setDeadlineError(error)
    if (error) return
    if (!deadlineConfirm) {
      setDeadlineConfirm(true)
      return
    }
    const payload = {
      deadlineAt: fromKstDateTime(deadline)!,
      eventId: view.eventId,
      roundId: view.roundId,
    }
    setPending('deadline')
    setManagementError(undefined)
    setMessage(undefined)
    try {
      const result = await updateAvailabilityDeadline({
        data: { ...payload, commandId: commandId('deadline', payload) },
      })
      if (!result.ok) setManagementError(result.message)
      else {
        setDeadlineOpen(false)
        setDeadlineConfirm(false)
        await afterSuccess('deadline', '입력 기한을 변경했습니다.')
      }
    } catch {
      setManagementError(
        '네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.',
      )
    } finally {
      setPending(undefined)
    }
  }
  const selectedPeriod = (): EventPeriodInput | undefined => {
    if (periodKind === 'day') return isDate(day) ? { kind: 'day', date: day } : undefined
    if (periodKind === 'week')
      return isKstMonday(monday) ? { kind: 'week', monday } : undefined
    const parts = /^(\d{4})-(\d{2})$/.exec(month)
    return parts && Number(parts[2]) >= 1 && Number(parts[2]) <= 12
      ? { kind: 'month', year: Number(parts[1]), month: Number(parts[2]) }
      : undefined
  }
  const validPeriod = () => {
    const selected = selectedPeriod()
    if (!selected && periodKind === 'day') return '플레이할 날짜를 선택하십시오.'
    if (!selected)
      return periodKind === 'week'
        ? '실제 월요일 날짜를 선택하십시오.'
        : '유효한 연도와 월을 선택하십시오.'
    const currentStart = toKstDateTime(view.period.startsAt)
    if (selected.kind === view.period.kind && (selected.kind === 'day' ? selected.date === currentStart.slice(0, 10) : selected.kind === 'week'
      ? selected.monday === currentStart.slice(0, 10)
      : month === currentStart.slice(0, 7))) return '현재와 다른 플레이 기간을 선택하십시오.'
    const end =
      selected.kind !== 'month'
        ? new Date(`${selected.kind === 'day' ? selected.date : selected.monday}T00:00:00+09:00`).getTime() +
          (selected.kind === 'day' ? 1 : 7) * 86_400_000
        : new Date(
            Date.UTC(selected.year, selected.month, 1) - 9 * 3_600_000,
          ).getTime()
    return end <= Date.now()
      ? '지나지 않은 플레이 기간을 선택하십시오.'
      : undefined
  }
  async function changePeriod() {
    const error = validPeriod()
    setPeriodError(error)
    if (error) return
    if (!periodConfirm) {
      setPeriodConfirm(true)
      return
    }
    const payload = {
      eventId: view.eventId,
      period: selectedPeriod()!,
      roundId: view.roundId,
    }
    setPending('period')
    setManagementError(undefined)
    setMessage(undefined)
    try {
      const result = await updateAvailabilityPeriod({
        data: { ...payload, commandId: commandId('period', payload) },
      })
      if (!result.ok) setManagementError(result.message)
      else if (!(await onMoveToRound(view.eventId, result.value.roundId)))
        setManagementError(
          '새 회차를 만들었지만 최신 화면을 불러오지 못했습니다. 잠시 후 다시 시도하십시오.',
        )
    } catch {
      setManagementError(
        '네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.',
      )
    } finally {
      setPending(undefined)
    }
  }
  async function cancel() {
    const payload = { eventId: view.eventId }
    setPending('cancel')
    setManagementError(undefined)
    setMessage(undefined)
    try {
      const result = await cancelRecruitmentEvent({
        data: { ...payload, commandId: commandId('cancel', payload) },
      })
      if (!result.ok) setManagementError(result.message)
      else {
        setCancelOpen(false)
        await afterSuccess('cancel', '모집을 취소했습니다.')
      }
    } catch {
      setManagementError(
        '네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.',
      )
    } finally {
      setPending(undefined)
    }
  }
  async function propose() {
    if (!view.actions.canPropose || pending || !proposalStart) return
    const payload = { eventId: view.eventId, roundId: view.roundId, startAt: proposalStart }
    setPending('propose')
    setProposalError(undefined)
    try {
      const result = await proposeSchedule({ data: { ...payload, commandId: commandId('propose', payload) } })
      if (!result.ok) setProposalError(result.message)
      else if (result.value.phase === 'availability') setProposalError('새 시간 입력 회차가 열렸습니다. 최신 상태를 확인하십시오.')
      else {
        await navigate({ params: { eventId: view.eventId, proposalId: result.value.proposalId }, to: '/parties/$eventId/proposals/$proposalId' })
      }
    } catch {
      setProposalError('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.')
    } finally { setPending(undefined) }
  }
  async function refreshCommon() {
    setPending('refresh')
    const updated = await onRefresh(view.eventId, view.roundId)
    setPending(undefined)
    if (!updated) showError('최신 공통 시간을 불러오지 못했습니다.')
    return updated
  }
  function openPeriod() {
    setPeriodError(undefined)
    setManagementError(undefined)
    setPeriodConfirm(false)
    setPeriodOpen(true)
  }
  const locked = !hydrated || Boolean(pending) || !view.actions.canSave
  const normalizedDraft = normalizeRanges(draft)
  const hasSelectedAvailability = normalizedDraft.length > 0
  const hasSufficientDuration =
    hydrated &&
    availabilityCheckedAt !== undefined &&
    hasSufficientAvailabilityDuration(
      normalizedDraft,
      view.durationMinutes,
      availabilityCheckedAt,
    )
  const durationHint =
    hydrated && hasSelectedAvailability && !hasSufficientDuration
      ? `플레이 ${durationLabel(view.durationMinutes)} 이상 연속으로 가능한 시간을 선택하십시오.`
      : undefined
  const submittedDraft = Boolean(view.submittedAt) && sameRanges(draft, view.submittedRanges)
  const submissionLabel = submittedDraft ? '제출함' : view.submittedAt ? '변경 후 미제출' : '미제출'
  const canSubmit =
    !locked &&
    view.actions.canSubmit &&
    (!hasSelectedAvailability || hasSufficientDuration) &&
    !submittedDraft
  const dialogLocked = Boolean(pending)
  const complete = view.respondedCount === view.requiredCount
  const hasCommon = complete && view.commonWindows.length > 0
  const reviewing = hasCommon && !personal
  useEffect(() => { if (!reviewing) setVisitedEditor(true) }, [reviewing])
  function openPersonal() {
    const picked = view.commonWindows.find(w => proposalStart && w.startAt <= proposalStart && proposalStart < w.endAt)
    setFocusedRange(picked && proposalStart ? { ...picked, startAt: proposalStart } : view.commonWindows[0])
    setPersonal(true)
  }
  const back = <PartyBackLink eventId={view.eventId} />
  async function refreshInput() {
    if (pending) return
    setPending('refresh')
    const refreshed = await onRefresh(view.eventId, view.roundId)
    setPending(undefined)
    if (refreshed) setMessage(undefined)
    else showError('최신 상태를 불러오지 못했습니다.')
  }
  const feedback = message && <div className={message.ok ? 'input-feedback success' : 'input-feedback'} role={message.ok ? 'status' : 'alert'}>
    {message.ok && <Icon name="check" size={16} />}<span>{message.text}</span>
    {!message.ok && view.actions.canSave && <Button compact disabled={Boolean(pending)} onClick={refreshInput} variant="ghost">최신 상태 확인</Button>}
  </div>
  const periodStart = toKstDateTime(view.period.startsAt).slice(0, 10)
  const periodEnd = toKstDateTime(new Date(Date.parse(view.period.endsAt) - 1).toISOString()).slice(0, 10)
  const playPeriod = view.period.kind === 'day' ? playDateLabel(periodStart) : `${playDateLabel(periodStart)} – ${playDateLabel(periodEnd, periodStart)}`
  const deadlineKst = toKstDateTime(view.deadlineAt)
  const deadlineLabel = `${playDateLabel(deadlineKst.slice(0, 10))} ${deadlineKst.slice(11)}`
  return (
    <AppShell focusBack={back} focusTitle={reviewing ? view.game.name ?? '게임 약속' : undefined} showNavigation={false} viewer={viewer}>
      <div className={reviewing ? 'focus-shell' : 'focus-shell input-focus'}>
        <main className={reviewing ? 'page stack availability-page' : 'page availability-page input-workspace'}>
          {hasCommon && <div id="common-times" hidden={!reviewing}><CommonWeek singleDate={view.period.kind === 'day' ? periodStart : undefined} windows={view.commonWindows} duration={view.durationMinutes} members={view.requiredCount}
            canPropose={view.actions.canPropose} disabled={!hydrated || Boolean(pending)} selected={proposalStart}
            onPersonal={openPersonal} onPick={start => { setProposalStart(start); setProposalError(undefined); setProposalOpen(true) }} /></div>}
          {!reviewing && <header className="input-intro">
            <p className="input-game"><Icon name="gamepad" size={18} />{view.game.name ?? '게임 약속'}</p>
            <div className="input-title-row">
              <h1 className="page-title">가능한 시간 선택</h1>
              <span className="input-state" data-submitted={submittedDraft}>{submittedDraft && <Icon name="check" size={14} />}{submissionLabel}</span>
            </div>
            <div className="input-facts">
              <span><Icon name="calendar" size={16} /><span className="sr-only">플레이 기간 </span>{playPeriod}</span>
              <span><Icon name="clock" size={16} />플레이 {durationLabel(view.durationMinutes)}</span>
            </div>
          </header>}
          {reviewing && feedback}
          {!reviewing && !view.actions.canSave && <div className="input-expired">
            <p className="field-error" role="alert">입력 기한이 지났습니다. 방장이 기한을 연장한 뒤 최신 상태를 확인하십시오.</p>
            <Button compact disabled={Boolean(pending)} onClick={refreshInput} variant="secondary">최신 상태 확인</Button>
          </div>}
          {(!reviewing || visitedEditor) && <div className="input-editor-pane" hidden={reviewing}><AvailabilityEditor
            commonWindows={view.commonWindows}
            disabled={locked}
            durationMinutes={view.durationMinutes}
            focusedRange={focusedRange}
            onChange={updateDraft}
            period={view.period}
            ranges={draft}
          /></div>}
          <aside className={reviewing ? undefined : 'input-sidebar'} aria-label={reviewing ? '모집 관리' : '제출 현황 및 관리'} hidden={reviewing && !view.isHost}>
            {(!reviewing || view.isHost) && <section className="input-progress" aria-label="제출 현황">
              {!reviewing && <>
                <div className="input-progress-heading"><h2>제출 현황</h2><span>{view.respondedCount}<span> / {view.requiredCount}명</span></span></div>
                <progress aria-label="참가자 제출 현황" value={view.respondedCount} max={view.requiredCount} />
              </>}
              {view.isHost && <SubmissionRoster participants={view.participants} disabled={!hydrated || Boolean(pending)} onRefresh={refreshInput} />}
              {!reviewing && <>
                <div className="input-deadline"><span>입력 마감 · 한국 시간</span><time dateTime={view.deadlineAt}>{deadlineLabel}</time></div>
                {hasCommon ? <Button compact variant="secondary" disabled={!hydrated || Boolean(pending)} onClick={() => setPersonal(false)}>공통 시간표 보기<Icon name="arrow-right" size={16} /></Button> :
                  <div id="common-times" className="input-common" aria-label="공통 시간 현황">
                    <h3 className="input-common-title">전원 공통 시간</h3>
                    <p className="support-text">{complete
                      ? `모두 ${durationLabel(view.durationMinutes)} 연속으로 플레이할 수 있는 시간이 없습니다.`
                      : '모두 제출하면 공통 시간을 확인할 수 있습니다.'}</p>
                    {view.actions.canChangePeriod ? <Button compact variant="secondary" disabled={!hydrated || Boolean(pending)} onClick={openPeriod}>기간 변경</Button>
                      : !complete && view.submittedAt && <Button compact variant="secondary" disabled={!hydrated || Boolean(pending)} onClick={refreshCommon}>{pending === 'refresh' ? '확인 중' : '공통 시간 확인'}</Button>}
                  </div>}
              </>}
            </section>}
            {view.isHost && <HostControls
              disabled={!hydrated || Boolean(pending)}
              onCancel={() => {
                setManagementError(undefined)
                setCancelOpen(true)
              }}
              onDeadline={() => {
                setDeadlineError(undefined)
                setManagementError(undefined)
                setDeadlineConfirm(false)
                setDeadlineOpen(true)
              }}
            />}
          </aside>
        </main>
        {!reviewing && <div className="focus-action-bar">
          <div className="input-dock">
            {feedback}
            {durationHint && <p className="field-error" role="alert">{durationHint}</p>}
            <div className="availability-actions">
              <span className="availability-action-summary" role="status">{normalizedDraft.length ? `선택한 구간 ${normalizedDraft.length}개` : `필요한 플레이 시간 ${durationLabel(view.durationMinutes)}`}</span>
              <Button
                disabled={locked}
                onClick={() => mutate('save')}
                variant="secondary"
              >
                {pending === 'save' ? '저장 중' : '초안 저장'}
              </Button>
              <Button
                disabled={!canSubmit}
                onClick={() =>
                  !hasSelectedAvailability ? setEmptyOpen(true) : mutate('submit')
                }
              >
                {pending === 'submit' ? '제출 중' : hasSelectedAvailability ? '제출하기' : '시간 없음으로 제출하기'}
              </Button>
            </div>
          </div>
        </div>}
      </div>
      <Dialog
        onOpenChange={(open) => {
          if (!dialogLocked) setEmptyOpen(open)
        }}
        open={emptyOpen}
      >
        <DialogContent>
          <DialogTitle className="section-title">
            가능한 시간 없음으로 제출하시겠습니까?
          </DialogTitle>
          <DialogDescription className="support-text">
            빈 제출은 가능한 시간이 없다는 응답으로 처리됩니다.
          </DialogDescription>
          <div className="dialog-actions">
            <Button
              disabled={dialogLocked}
              onClick={() => setEmptyOpen(false)}
              variant="secondary"
            >
              돌아가기
            </Button>
            <Button disabled={dialogLocked} onClick={() => mutate('submit')}>
              제출하기
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <DeadlineDialog
        confirming={deadlineConfirm}
        deadline={deadline}
        disabled={dialogLocked}
        error={deadlineError}
        minimum={deadlineMinimum}
        onChange={setDeadline}
        onClose={() => {
          if (!dialogLocked) setDeadlineOpen(false)
        }}
        onSubmit={changeDeadline}
        open={deadlineOpen}
        previous={view.deadlineAt}
        requestError={managementError}
      />
      <PeriodDialog
        confirming={periodConfirm}
        disabled={dialogLocked}
        error={periodError}
        day={day}
        onDay={setDay}
        kind={periodKind}
        monday={monday}
        month={month}
        onClose={() => {
          if (!dialogLocked) setPeriodOpen(false)
        }}
        onKind={setPeriodKind}
        onMonday={setMonday}
        onMonth={setMonth}
        onSubmit={changePeriod}
        open={periodOpen}
        previous={view.period}
        requestError={managementError}
        selectedLabel={
          periodKind === 'day' ? day : periodKind === 'week' ? `${monday}부터 7일` : `${month} 전체`
        }
      />
      <CancelDialog
        disabled={dialogLocked}
        onClose={() => {
          if (!dialogLocked) setCancelOpen(false)
        }}
        onConfirm={cancel}
        open={cancelOpen}
        requestError={managementError}
      />
      <Dialog onOpenChange={(open) => { if (!dialogLocked) setProposalOpen(open) }} open={proposalOpen}>
        <DialogContent>
          <DialogTitle className="section-title">{view.actions.canPropose ? '이 시간으로 제안하시겠습니까?' : '공통 시간 확인'}</DialogTitle>
          {proposalStart && <ProposedTime start={proposalStart} duration={view.durationMinutes} />}
          {view.actions.canPropose && proposalStart && <p className="proposal-deadline"><span>응답 기한{Date.parse(proposalStart) - Date.now() < 86_400_000 && ' · 플레이 시작까지'}</span><strong>{toKstDateTime(new Date(Math.min(Date.now() + 86_400_000, Date.parse(proposalStart))).toISOString()).replace('T', ' ')}</strong></p>}
          <DialogDescription className="support-text">{view.actions.canPropose ? '방장의 동의가 함께 기록됩니다. 전원 동의 후 확정됩니다.' : '방장이 일정을 제안하면 동의 요청을 받습니다.'}</DialogDescription>
          {proposalError && <div className="stack-small">
            <p className="field-error" role="alert">{proposalError}</p>
            <Button compact variant="secondary" disabled={dialogLocked} onClick={async () => {
              setPending('refresh')
              if (await onRefresh(view.eventId, view.roundId)) {
                setProposalOpen(false)
                setProposalStart(undefined)
              } else setProposalError('최신 공통 시간을 불러오지 못했습니다.')
              setPending(undefined)
            }}>최신 공통 시간 확인</Button>
          </div>}
          <div className="dialog-actions">
            <Button disabled={dialogLocked} onClick={() => setProposalOpen(false)} variant="secondary">{view.actions.canPropose ? '다시 선택' : '닫기'}</Button>
            {view.actions.canPropose && <Button disabled={dialogLocked} onClick={propose}>{pending === 'propose' ? '제안 중' : '일정 제안'}</Button>}
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  )
}

function DeadlineDialog({
  confirming,
  deadline,
  disabled,
  error,
  minimum,
  onChange,
  onClose,
  onSubmit,
  open,
  previous,
  requestError,
}: {
  readonly confirming: boolean
  readonly deadline: string
  readonly disabled: boolean
  readonly error?: string
  readonly onChange: (value: string) => void
  readonly onClose: () => void
  readonly onSubmit: () => void
  readonly open: boolean
  readonly minimum?: string
  readonly previous: string
  readonly requestError?: string
}) {
  return (
    <Dialog
      onOpenChange={() => {
        if (!disabled) onClose()
      }}
      open={open}
    >
      <DialogContent>
        <DialogTitle className="section-title">입력 기한 변경</DialogTitle>
        <DialogDescription className="support-text">
          현재 기한: {toKstDateTime(previous).replace('T', ' ')}. 미응답은
          그대로 유지되고 이미 보낸 요청을 다시 보내지 않습니다.
        </DialogDescription>
        {confirming ? (
          <p className="support-text">
            새 기한: {deadline.replace('T', ' ')}. 이 기한으로 변경하시겠습니까?
          </p>
        ) : (
          <DeadlinePicker
            disabled={disabled}
            error={error}
            label="새 기한 (한국 시간)"
            min={minimum}
            onChange={onChange}
            value={deadline}
          />
        )}
        {requestError ? (
          <p className="field-error" role="alert">
            {requestError}
          </p>
        ) : null}
        <div className="dialog-actions">
          <Button disabled={disabled} onClick={onClose} variant="secondary">
            취소
          </Button>
          <Button disabled={disabled} onClick={onSubmit}>
            {confirming ? '기한 변경 확인' : '다음'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
function PeriodDialog({
  confirming,
  disabled,
  error,
  kind,
  day,
  onDay,
  monday,
  month,
  onClose,
  onKind,
  onMonday,
  onMonth,
  onSubmit,
  open,
  previous,
  requestError,
  selectedLabel,
}: {
  readonly confirming: boolean
  readonly disabled: boolean
  readonly error?: string
  readonly kind: 'day' | 'week' | 'month'
  readonly day: string
  readonly onDay: (value: string) => void
  readonly monday: string
  readonly month: string
  readonly onClose: () => void
  readonly onKind: (kind: 'day' | 'week' | 'month') => void
  readonly onMonday: (value: string) => void
  readonly onMonth: (value: string) => void
  readonly onSubmit: () => void
  readonly open: boolean
  readonly previous: Current['period']
  readonly requestError?: string
  readonly selectedLabel: string
}) {
  return (
    <Dialog
      onOpenChange={() => {
        if (!disabled) onClose()
      }}
      open={open}
    >
      <DialogContent>
        <DialogTitle className="section-title">플레이 기간 변경</DialogTitle>
        <DialogDescription className="support-text">
          현재 기간: {toKstDateTime(previous.startsAt).slice(0, 10)}
          {previous.kind !== 'day' && '–' + toKstDateTime(
            new Date(new Date(previous.endsAt).getTime() - 1).toISOString(),
          ).slice(0, 10)}
          . 전원에게 다시 입력을 요청하고 기한은 24시간으로 시작합니다. 겹치는
          기존 시간은 초안으로만 남고 모두 다시 제출해야 합니다.
        </DialogDescription>
        {confirming ? (
          <p className="support-text">
            새 기간: {selectedLabel}. 새 회차에서 전원이 다시 제출해야 합니다.
          </p>
        ) : (
          <>
            <div className="segment-control">
              <label><input checked={kind === 'day'} disabled={disabled} name="period-kind" onChange={() => onKind('day')} type="radio" /> 일</label>
              <label>
                <input
                  checked={kind === 'week'}
                  disabled={disabled}
                  name="period-kind"
                  onChange={() => onKind('week')}
                  type="radio"
                />{' '}
                주
              </label>
              <label>
                <input
                  checked={kind === 'month'}
                  disabled={disabled}
                  name="period-kind"
                  onChange={() => onKind('month')}
                  type="radio"
                />{' '}
                월
              </label>
            </div>
            <PeriodPicker
              disabled={disabled}
              error={error}
              kind={kind}
              onChange={kind === 'day' ? onDay : kind === 'week' ? onMonday : onMonth}
              value={kind === 'day' ? day : kind === 'week' ? monday : month}
            />
          </>
        )}
        {requestError ? (
          <p className="field-error" role="alert">
            {requestError}
          </p>
        ) : null}
        <div className="dialog-actions">
          <Button disabled={disabled} onClick={onClose} variant="secondary">
            취소
          </Button>
          <Button disabled={disabled} onClick={onSubmit}>
            {confirming ? '기간 변경 확인' : '다음'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
function CancelDialog({
  disabled,
  onClose,
  onConfirm,
  open,
  requestError,
}: {
  readonly disabled: boolean
  readonly onClose: () => void
  readonly onConfirm: () => void
  readonly open: boolean
  readonly requestError?: string
}) {
  return (
    <Dialog
      onOpenChange={() => {
        if (!disabled) onClose()
      }}
      open={open}
    >
      <DialogContent>
        <DialogTitle className="section-title">모집을 취소하시겠습니까?</DialogTitle>
        <DialogDescription className="support-text">
          참가자에게 취소를 알리고 현재 시간 입력을 중단합니다. 이 작업은 되돌릴
          수 없습니다.
        </DialogDescription>
        {requestError ? (
          <p className="field-error" role="alert">
            {requestError}
          </p>
        ) : null}
        <div className="dialog-actions">
          <Button disabled={disabled} onClick={onClose} variant="secondary">
            돌아가기
          </Button>
          <Button disabled={disabled} onClick={onConfirm} variant="destructive">
            모집 취소
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
function HostControls({
  disabled,
  onCancel,
  onDeadline,
}: {
  readonly disabled: boolean
  readonly onCancel: () => void
  readonly onDeadline: () => void
}) {
  const showManagement = useRouterState({ select: state => state.location.hash === 'availability-management' })
  const controls = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (showManagement && controls.current) controls.current.open = true
  }, [showManagement])
  const actions = (
      <div className="party-actions">
        <Button disabled={disabled} onClick={onDeadline} variant="secondary">
          기한 변경
        </Button>
        <Button disabled={disabled} onClick={onCancel} variant="destructive">
          모집 취소
        </Button>
      </div>
  )
  return <details className="common-management" id="availability-management" ref={controls}><summary>방장 관리</summary>{actions}</details>
}
