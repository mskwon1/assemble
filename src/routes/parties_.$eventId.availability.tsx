import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
} from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import {
  AvailabilityEditor,
  fromKstDateTime,
  toKstDateTime,
  type AvailabilityRange,
} from '../components/scheduling/availability-editor'
import { ProposalCandidateForm, ProposalScheduleSummary } from '../components/scheduling/proposal-ui'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../components/ui/dialog'
import { Field } from '../components/ui/field'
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
import { hasSufficientAvailabilityDuration } from '../modules/events/availability-duration'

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
type Pending = 'save' | 'submit' | 'deadline' | 'period' | 'cancel' | 'propose' | undefined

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

function normalizeRanges(
  ranges: readonly AvailabilityRange[],
): readonly AvailabilityRange[] {
  const sorted = ranges
    .map((range) => ({
      end: new Date(range.endAt).getTime(),
      start: new Date(range.startAt).getTime(),
    }))
    .filter((range) => Number.isFinite(range.start) && range.start < range.end)
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const merged: { start: number; end: number }[] = []
  for (const range of sorted) {
    const prior = merged.at(-1)
    if (prior && range.start <= prior.end)
      prior.end = Math.max(prior.end, range.end)
    else merged.push({ ...range })
  }
  return merged.map((range) => ({
    startAt: new Date(range.start).toISOString(),
    endAt: new Date(range.end).toISOString(),
  }))
}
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
  const navigate = useNavigate()
  const [view, setView] = useState<View>(loaded.view)
  const [drafts, setDrafts] = useState<
    Record<string, readonly AvailabilityRange[]>
  >({})
  useEffect(() => setView(loaded.view), [loaded.view])
  const refresh = async (eventId: string, roundId?: string) => {
    if (!uuid.test(eventId) || (roundId !== undefined && !uuid.test(roundId)))
      return false
    try {
      const result = await getAvailabilityView({
        data: { eventId, ...(roundId ? { roundId } : {}) },
      })
      if (!result.ok) return false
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
  const saveDraft = (roundId: string, ranges: readonly AvailabilityRange[]) =>
    setDrafts((previous) => ({ ...previous, [roundId]: ranges }))
  const retainedDrafts = Object.values(drafts).flat()
  if (view.status === 'load-failure')
    return (
      <StatePanel
        description="작성 중인 입력은 이 브라우저에 남아 있어요. 연결을 확인한 뒤 다시 시도해 주세요."
        drafts={retainedDrafts}
        onRetry={() => refresh(loaded.view.eventId, loaded.requestedRoundId)}
        title="최신 상태를 불러오지 못했어요"
        viewer={loaded.viewer}
      />
    )
  if (view.status === 'unavailable')
    return (
      <StatePanel
        description="주소가 잘못되었거나 더 이상 사용할 수 없는 회차예요."
        drafts={retainedDrafts}
        eventId={view.eventId}
        title="시간 입력 회차를 찾을 수 없어요"
        viewer={loaded.viewer}
      />
    )
  if (view.status === 'stale')
    return (
      <StatePanel
        description="이전 회차의 초안은 자동으로 제출되지 않았어요."
        drafts={retainedDrafts}
        eventId={view.eventId}
        roundId={view.currentRoundId}
        title="새 시간 입력 회차가 있어요"
        viewer={loaded.viewer}
      />
    )
  if (view.status === 'forbidden')
    return (
      <StatePanel
        description="현재 참가자만 가능한 시간을 입력할 수 있어요."
        drafts={retainedDrafts}
        eventId={view.eventId}
        title="시간 입력 권한이 없어요"
        viewer={loaded.viewer}
      />
    )
  if (!isCurrent(view)) return null
  return (
    <CurrentAvailability
      initialDraft={drafts[view.roundId] ?? view.draftRanges}
      keepDraft={saveDraft}
      key={view.roundId}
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
                이 브라우저에 남아 있는 이전 회차 초안이에요. 새 회차에는
                자동으로 제출되지 않아요.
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
  keepDraft,
  onMoveToRound,
  onRefresh,
  view,
  viewer,
}: {
  readonly initialDraft: readonly AvailabilityRange[]
  readonly keepDraft: (
    roundId: string,
    draft: readonly AvailabilityRange[],
  ) => void
  readonly onMoveToRound: (eventId: string, roundId: string) => Promise<boolean>
  readonly onRefresh: (eventId: string, roundId?: string) => Promise<boolean>
  readonly view: Current
  readonly viewer: Viewer
}) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState(initialDraft)
  const [hydrated, setHydrated] = useState(false)
  const [availabilityCheckedAt, setAvailabilityCheckedAt] = useState<Date>()
  const [message, setMessage] = useState<string>()
  const [pending, setPending] = useState<Pending>()
  const [emptyOpen, setEmptyOpen] = useState(false)
  const [deadlineOpen, setDeadlineOpen] = useState(false)
  const [deadlineConfirm, setDeadlineConfirm] = useState(false)
  const [deadline, setDeadline] = useState(toKstDateTime(view.deadlineAt))
  const [deadlineMinimum, setDeadlineMinimum] = useState<string>()
  const [deadlineError, setDeadlineError] = useState<string>()
  const [periodOpen, setPeriodOpen] = useState(false)
  const [periodConfirm, setPeriodConfirm] = useState(false)
  const [periodKind, setPeriodKind] = useState<'week' | 'month'>(
    view.period.kind,
  )
  const [monday, setMonday] = useState(
    toKstDateTime(view.period.startsAt).slice(0, 10),
  )
  const [month, setMonth] = useState(
    toKstDateTime(view.period.startsAt).slice(0, 7),
  )
  const [periodError, setPeriodError] = useState<string>()
  const [managementError, setManagementError] = useState<string>()
  const [cancelOpen, setCancelOpen] = useState(false)
  const [proposalStart, setProposalStart] = useState<string>()
  const [proposalOpen, setProposalOpen] = useState(false)
  const [focusedRange, setFocusedRange] = useState<AvailabilityRange>()
  const attempts = useRef(
    new Map<string, { readonly id: string; readonly signature: string }>(),
  )
  useEffect(() => {
    setHydrated(true)
    setAvailabilityCheckedAt(new Date())
    setDeadlineMinimum(toKstDateTime(new Date().toISOString()))
  }, [])
  const updateDraft = (ranges: readonly AvailabilityRange[]) => {
    attempts.current.delete('save')
    attempts.current.delete('submit')
    setDraft(ranges)
    setAvailabilityCheckedAt(new Date())
    keepDraft(view.roundId, ranges)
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
    setMessage(
      fresh
        ? success
        : `${success} 최신 화면을 불러오지 못했어요. 작성 중인 입력은 유지했어요.`,
    )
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
    keepDraft(view.roundId, draft)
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
      if (!result.ok) setMessage(result.message)
      else {
        setEmptyOpen(false)
        await afterSuccess(
          kind,
          kind === 'save' ? '초안을 저장했어요.' : '가능한 시간을 제출했어요.',
        )
      }
    } catch {
      setMessage('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도해 주세요.')
    } finally {
      setPending(undefined)
    }
  }
  const validDeadline = () => {
    const value = fromKstDateTime(deadline)
    return !value
      ? '한국 시간 날짜와 시간을 모두 입력해 주세요.'
      : new Date(value) <= new Date()
        ? '미래의 한국 시간 기한을 입력해 주세요.'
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
        await afterSuccess('deadline', '입력 기한을 변경했어요.')
      }
    } catch {
      setManagementError(
        '네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도해 주세요.',
      )
    } finally {
      setPending(undefined)
    }
  }
  const selectedPeriod = ():
    | { readonly kind: 'week'; readonly monday: string }
    | { readonly kind: 'month'; readonly year: number; readonly month: number }
    | undefined => {
    if (periodKind === 'week')
      return isKstMonday(monday) ? { kind: 'week', monday } : undefined
    const parts = /^(\d{4})-(\d{2})$/.exec(month)
    return parts && Number(parts[2]) >= 1 && Number(parts[2]) <= 12
      ? { kind: 'month', year: Number(parts[1]), month: Number(parts[2]) }
      : undefined
  }
  const validPeriod = () => {
    const selected = selectedPeriod()
    if (!selected)
      return periodKind === 'week'
        ? '실제 월요일 날짜를 선택해 주세요.'
        : '유효한 연도와 월을 선택해 주세요.'
    const end =
      selected.kind === 'week'
        ? new Date(`${selected.monday}T00:00:00+09:00`).getTime() +
          7 * 86_400_000
        : new Date(
            Date.UTC(selected.year, selected.month, 1) - 9 * 3_600_000,
          ).getTime()
    return end <= Date.now()
      ? '지나지 않은 모집 기간을 선택해 주세요.'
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
          '새 회차를 만들었지만 최신 화면을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
        )
    } catch {
      setManagementError(
        '네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도해 주세요.',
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
        await afterSuccess('cancel', '모집을 취소했어요.')
      }
    } catch {
      setManagementError(
        '네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도해 주세요.',
      )
    } finally {
      setPending(undefined)
    }
  }
  async function propose() {
    if (!proposalStart) return
    const payload = { eventId: view.eventId, roundId: view.roundId, startAt: proposalStart }
    setPending('propose')
    setMessage(undefined)
    try {
      const result = await proposeSchedule({ data: { ...payload, commandId: commandId('propose', payload) } })
      if (!result.ok) setMessage(result.message)
      else if (result.value.phase === 'availability') setMessage('새 시간 입력 회차가 열렸어요. 최신 상태를 확인해 주세요.')
      else {
        setProposalOpen(false)
        await navigate({ params: { eventId: view.eventId, proposalId: result.value.proposalId }, to: '/parties/$eventId/proposals/$proposalId' })
      }
    } catch {
      setMessage('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도해 주세요.')
    } finally { setPending(undefined) }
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
      ? `플레이 ${view.durationMinutes}분 이상 연속으로 가능한 시간을 선택해 주세요.`
      : undefined
  const canSubmit =
    !locked &&
    view.actions.canSubmit &&
    (!hasSelectedAvailability || hasSufficientDuration) &&
    (!sameRanges(draft, view.submittedRanges) || !view.submittedAt)
  const dialogLocked = Boolean(pending)
  return (
    <AppShell showNavigation={false} viewer={viewer}>
      <div className="focus-shell">
        <header className="focus-header">
          <Link
            className="back-link"
            params={{ eventId: view.eventId }}
            to="/parties/$eventId"
          >
            모집으로
          </Link>
          <div>
            <strong>{view.game.name ?? '게임 약속'}</strong>
            <p className="support-text">
              {view.requiredCount}명 중 {view.respondedCount}명 제출 · 기한{' '}
              {toKstDateTime(view.deadlineAt).replace('T', ' ')}
            </p>
          </div>
        </header>
        <main className="page stack availability-page">
          <Card className="availability-summary">
            <h1 className="page-title">가능한 시간 선택</h1>
            <p className="support-text">
              모집 기간: {toKstDateTime(view.period.startsAt).slice(0, 10)}–
              {toKstDateTime(
                new Date(
                  new Date(view.period.endsAt).getTime() - 1,
                ).toISOString(),
              ).slice(0, 10)}{' '}
              · 플레이 {view.durationMinutes}분
            </p>
            {!view.actions.canSave ? (
              <div className="stack-small">
                <p className="field-error" role="alert">
                  입력 기한이 지났어요. 방장이 기한을 연장한 뒤 최신 상태를
                  확인해 주세요.
                </p>
                <Button
                  compact
                  disabled={Boolean(pending)}
                  onClick={async () => {
                    if (!(await onRefresh(view.eventId, view.roundId)))
                      setMessage('최신 상태를 불러오지 못했어요.')
                  }}
                  variant="ghost"
                >
                  최신 상태 확인
                </Button>
              </div>
            ) : view.submittedAt ? (
              <p className="state-panel state-panel-loading">
                제출함 · 현재 초안을 다시 제출하면 반영돼요.
              </p>
            ) : (
              <p className="support-text">아직 제출하지 않았어요.</p>
            )}
          </Card>
          {message ? (
            <p className="field-error" role="alert">
              {message}
              {view.actions.canSave ? (
                <Button
                  compact
                  disabled={Boolean(pending)}
                  onClick={async () => {
                    if (!(await onRefresh(view.eventId, view.roundId)))
                      setMessage('최신 상태를 불러오지 못했어요.')
                  }}
                  variant="ghost"
                >
                  최신 상태 확인
                </Button>
              ) : null}
            </p>
          ) : null}
          {durationHint ? (
            <p className="field-error" role="alert">
              {durationHint}
            </p>
          ) : null}
          <AvailabilityEditor
            commonWindows={view.commonWindows}
            disabled={locked}
            focusedRange={focusedRange}
            onChange={updateDraft}
            period={view.period}
            ranges={draft}
          />
          <CommonWindows
            complete={view.respondedCount === view.requiredCount}
            onSelect={(range) => setFocusedRange({ ...range })}
            windows={view.commonWindows}
          />
          {view.actions.canPropose ? (
            <ProposalCandidateForm
              commonWindows={view.commonWindows}
              disabled={!hydrated || Boolean(pending)}
              durationMinutes={view.durationMinutes}
              onPropose={(startAt) => { setProposalStart(startAt); setProposalOpen(true) }}
            />
          ) : null}
          {view.isHost ? (
            <HostControls
              canPeriod={view.actions.canChangePeriod}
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
              onPeriod={() => {
                setPeriodError(undefined)
                setManagementError(undefined)
                setPeriodConfirm(false)
                setPeriodOpen(true)
              }}
            />
          ) : null}
        </main>
        <div className="focus-action-bar">
          <div className="availability-actions">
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
              {pending === 'submit' ? '제출 중' : '제출하기'}
            </Button>
          </div>
        </div>
      </div>
      <Dialog
        onOpenChange={(open) => {
          if (!dialogLocked) setEmptyOpen(open)
        }}
        open={emptyOpen}
      >
        <DialogContent>
          <DialogTitle className="section-title">
            가능한 시간 없음으로 제출할까요?
          </DialogTitle>
          <DialogDescription className="support-text">
            빈 제출은 가능한 시간이 없다는 응답으로 처리돼요.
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
          periodKind === 'week' ? `${monday}부터 7일` : `${month} 전체`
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
          <DialogTitle className="section-title">이 시간으로 제안할까요?</DialogTitle>
          {proposalStart ? <ProposalScheduleSummary durationMinutes={view.durationMinutes} schedule={{ startsAt: proposalStart, endsAt: new Date(new Date(proposalStart).getTime() + view.durationMinutes * 60_000).toISOString(), deadlineAt: new Date(Math.min(Date.now() + 86_400_000, new Date(proposalStart).getTime())).toISOString() }} /> : null}
          <DialogDescription className="support-text">방장의 동의가 함께 기록돼요. 현재 참가자 전원이 동의하면 확정돼요.</DialogDescription>
          {proposalStart && new Date(proposalStart).getTime() - Date.now() < 86_400_000 ? <p className="support-text">시작까지 24시간이 남지 않아 응답 기한을 시작 시각으로 맞췄어요.</p> : null}
          <div className="dialog-actions"><Button disabled={dialogLocked} onClick={() => setProposalOpen(false)} variant="secondary">돌아가기</Button><Button disabled={dialogLocked} onClick={propose}>{pending === 'propose' ? '제안 중' : '일정 제안'}</Button></div>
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
          그대로 유지되고 이미 보낸 요청을 다시 보내지 않아요.
        </DialogDescription>
        {confirming ? (
          <p className="support-text">
            새 기한: {deadline.replace('T', ' ')}. 이 기한으로 변경할까요?
          </p>
        ) : (
          <Field
            disabled={disabled}
            error={error}
            label="새 기한 (한국 시간)"
            min={minimum}
            onChange={(event) => onChange(event.target.value)}
            type="datetime-local"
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
  readonly kind: 'week' | 'month'
  readonly monday: string
  readonly month: string
  readonly onClose: () => void
  readonly onKind: (kind: 'week' | 'month') => void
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
        <DialogTitle className="section-title">모집 기간 변경</DialogTitle>
        <DialogDescription className="support-text">
          현재 기간: {toKstDateTime(previous.startsAt).slice(0, 10)}–
          {toKstDateTime(
            new Date(new Date(previous.endsAt).getTime() - 1).toISOString(),
          ).slice(0, 10)}
          . 전원에게 다시 입력을 요청하고 기한은 24시간으로 시작해요. 겹치는
          기존 시간은 초안으로만 남고 모두 다시 제출해야 해요.
        </DialogDescription>
        {confirming ? (
          <p className="support-text">
            새 기간: {selectedLabel}. 새 회차에서 전원이 다시 제출해야 해요.
          </p>
        ) : (
          <>
            <div className="segment-control">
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
            {kind === 'week' ? (
              <Field
                disabled={disabled}
                error={error}
                label="시작 월요일"
                onChange={(event) => onMonday(event.target.value)}
                type="date"
                value={monday}
              />
            ) : (
              <Field
                disabled={disabled}
                error={error}
                label="연도와 월"
                onChange={(event) => onMonth(event.target.value)}
                type="month"
                value={month}
              />
            )}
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
        <DialogTitle className="section-title">모집을 취소할까요?</DialogTitle>
        <DialogDescription className="support-text">
          참가자에게 취소를 알리고 현재 시간 입력을 중단해요. 이 작업은 되돌릴
          수 없어요.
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
function CommonWindows({
  complete,
  onSelect,
  windows,
}: {
  readonly complete: boolean
  readonly onSelect: (range: AvailabilityRange) => void
  readonly windows: readonly AvailabilityRange[]
}) {
  return (
    <Card className="stack-small">
      <h2 className="section-title">전원 공통 시간</h2>
      {!complete ? (
        <p className="support-text">모두 제출할 때까지 기다리고 있어요.</p>
      ) : windows.length === 0 ? (
        <p className="support-text">
          필요한 연속 플레이 시간의 공통 시간이 없어요.
        </p>
      ) : (
        <>
          <p className="support-text">
            초안을 수정해도 여기에는 반영되지 않아요. 다시 제출해 주세요.
          </p>
          <ul className="common-window-list">
            {windows.map((range) => (
              <li key={range.startAt}>
                <Button
                  compact
                  onClick={() => onSelect({ ...range })}
                  variant="ghost"
                >
                  {toKstDateTime(range.startAt).replace('T', ' ')}–
                  {toKstDateTime(range.endAt).replace('T', ' ')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
function HostControls({
  canPeriod,
  disabled,
  onCancel,
  onDeadline,
  onPeriod,
}: {
  readonly canPeriod: boolean
  readonly disabled: boolean
  readonly onCancel: () => void
  readonly onDeadline: () => void
  readonly onPeriod: () => void
}) {
  return (
    <Card className="stack-small">
      <h2 className="section-title">방장 관리</h2>
      <div className="party-actions">
        <Button disabled={disabled} onClick={onDeadline} variant="secondary">
          기한 변경
        </Button>
        {canPeriod ? (
          <Button disabled={disabled} onClick={onPeriod} variant="secondary">
            기간 변경
          </Button>
        ) : null}
        <Button disabled={disabled} onClick={onCancel} variant="destructive">
          모집 취소
        </Button>
      </div>
    </Card>
  )
}
