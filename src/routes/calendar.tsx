import FullCalendar, { type CalendarRef, type EventDisplayInfo, type SlotHeaderInfo } from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import listPlugin from '@fullcalendar/react/list'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import classicTheme from '@fullcalendar/react/themes/classic'
import koLocale from '@fullcalendar/react/locales/ko'
import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { Button } from '../components/ui/button'
import { Icon } from '../components/ui/icon'
import { Card } from '../components/ui/card'
import { CalendarItems, monthViews } from '../components/scheduling/confirmed-month'
import { CalendarInspector, calendarTime, useCompactCalendar, type CalendarSelection } from '../components/scheduling/calendar-inspector'
import { weeklyEvents, type WeekBlock } from '../components/scheduling/calendar-days'
import { listConfirmedCalendar } from '../server/calendar.functions'
import { getViewer } from '../server/identity.functions'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'

export const Route = createFileRoute('/calendar')({
  loader: async (): Promise<Viewer> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/calendar' } })
    return viewer
  },
  component: CalendarPage,
})

type Item = Awaited<ReturnType<typeof listConfirmedCalendar>>[number]
type View = 'confirmedMonth' | 'timeGridWeek' | 'listMonth'
type Range = { readonly startsAt: string; readonly endsAt: string }

const views: readonly { readonly id: View; readonly label: string }[] = [
  { id: 'confirmedMonth', label: '월' },
  { id: 'timeGridWeek', label: '주' },
  { id: 'listMonth', label: '목록' },
]
// Time-grid axis slots are offsets from midnight in the displayed calendar.
function weekSlotLabel({ time, text }: SlotHeaderInfo) {
  if (!time) return text
  const minutes = Math.floor(time.milliseconds / 60_000)
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
}

const calendarViews = {
  ...monthViews,
  timeGridWeek: {
    slotEventOverlap: false,
    slotHeaderContent: weekSlotLabel,
    columnEventClass: 'calendar-week-event',
    columnEventInnerClass: 'calendar-week-inner',
  },
}
const kstDateTime = new Intl.DateTimeFormat('ko-KR', {
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  month: 'long',
  timeZone: 'Asia/Seoul',
})

function sameRange(left: Range | undefined, right: Range): boolean {
  return left?.startsAt === right.startsAt && left.endsAt === right.endsAt
}

function CalendarEvent({ event }: EventDisplayInfo) {
  const block = event.extendedProps.block as WeekBlock | undefined
  if (block && event.start) return <span className="calendar-week-label">
    <strong>{event.title}</strong>
    <span>{calendarTime.format(event.start)}{block.items.length > 1 && event.end ? '–' + calendarTime.format(event.end) : ''}</span>
  </span>
  const item = event.extendedProps.item as Item
  const startsAt = kstDateTime.format(new Date(item.startsAt))
  const endsAt = kstDateTime.format(new Date(item.endsAt))

  return (
    <span className="confirmed-calendar-event">
      <strong>{item.game.name ?? '이름 없는 게임'}</strong>
      <span>{startsAt}–{endsAt}</span>
      <span>{item.activeParticipantCount}/{item.maximum}명 · 최소 {item.minimum}명</span>
    </span>
  )
}

function CalendarPage() {
  const viewer = Route.useLoaderData()
  const calendar = useRef<CalendarRef>(null)
  const latestRequest = useRef(0)
  const [items, setItems] = useState<readonly Item[]>([])
  const [range, setRange] = useState<Range>()
  const [view, setView] = useState<View>('confirmedMonth')
  const [periodTitle, setPeriodTitle] = useState('기간 확인 중')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [hydrated, setHydrated] = useState(false)
  const compact = useCompactCalendar()
  const [inspected, setInspected] = useState<CalendarSelection>()
  useEffect(() => setInspected(undefined), [compact, view, range])

  async function load(next: Range) {
    const request = ++latestRequest.current
    setLoading(true)
    setItems([])
    setError(undefined)
    try {
      const result = await listConfirmedCalendar({ data: next })
      if (request === latestRequest.current) setItems(result)
    } catch {
      if (request === latestRequest.current) setError('캘린더를 불러오지 못했습니다. 네트워크를 확인한 뒤 다시 시도하십시오.')
    } finally {
      if (request === latestRequest.current) setLoading(false)
    }
  }

  useEffect(() => {
    if (range) void load(range)
  }, [range?.endsAt, range?.startsAt])

  useEffect(() => setHydrated(true), [])

  function selectView(next: View) {
    const api = calendar.current?.getApi()
    if (api && api.view.type !== next) api.changeView(next)
  }

  function showPreviousPeriod() {
    calendar.current?.getApi().prev()
  }

  function showNextPeriod() {
    calendar.current?.getApi().next()
  }

  function showToday() {
    calendar.current?.getApi().today()
  }

  function retryCurrentRange() {
    if (range) void load(range)
  }

  const events = useMemo(() => {
    if (view === 'timeGridWeek') {
      return range ? weeklyEvents(items, range.startsAt.slice(0, 10), range.endsAt.slice(0, 10), compact) : []
    }
    return items.map(item => ({
      end: item.endsAt,
      id: item.eventId,
      item,
      start: item.startsAt,
      title: item.game.name ?? '이름 없는 게임',
      url: `/parties/${item.eventId}`,
    }))
  }, [items, range, view, compact])

  return (
    <AppShell viewer={viewer}>
      <main className="page stack">
        <header>
          <p className="eyebrow">확정 일정 · 한국 시간</p>
          <h1 className="page-title">캘린더</h1>
        </header>
        <section aria-busy={!hydrated} aria-label="확정 일정" className="confirmed-calendar" data-testid="confirmed-calendar">
          <div className="confirmed-calendar-toolbar">
            <h2 className="section-title">{periodTitle}</h2>
            <div aria-label="캘린더 보기" className="calendar-view-switch" role="group">
              {views.map(({ id, label }) => (
                <Button
                  aria-pressed={view === id}
                  compact
                  disabled={!range}
                  key={id}
                  onClick={() => selectView(id)}
                  variant={view === id ? 'primary' : 'secondary'}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div aria-label="캘린더 기간 이동" className="confirmed-calendar-controls" role="group">
              <Button aria-label="이전" compact disabled={!range} onClick={showPreviousPeriod} variant="ghost">
                <Icon name="chevron-left" />
              </Button>
              <Button compact disabled={!range} onClick={showToday} variant="secondary">
                오늘
              </Button>
              <Button aria-label="다음" compact disabled={!range} onClick={showNextPeriod} variant="ghost">
                <Icon name="chevron-right" />
              </Button>
            </div>
          </div>
          {hydrated ? <CalendarItems.Provider value={range && !loading && !error ? items : undefined}>
            <div className={view === 'timeGridWeek' ? 'calendar-week-viewport' : undefined}>
              <FullCalendar
                datesSet={(info) => {
                  const next = { endsAt: info.endStr.slice(0, 10) + 'T00:00:00+09:00', startsAt: info.startStr.slice(0, 10) + 'T00:00:00+09:00' }
                  const active = views.find(option => option.id === info.view.type)
                  if (active) setView(active.id)
                  setPeriodTitle(info.view.title)
                  setRange((current) => {
                    if (sameRange(current, next)) return current
                    return next
                  })
                }}
                editable={false}
                eventContent={CalendarEvent}
                eventClick={({ event, el }) => {
                  const block = event.extendedProps.block as WeekBlock | undefined
                  if (block) setInspected({ ...block, anchor: el, eventId: block.items.length === 1 ? block.items[0]?.eventId : undefined, surface: 'peek' })
                }}
                eventDidMount={({ event, el }) => { if (event.extendedProps.block) el.setAttribute('aria-haspopup', 'dialog') }}
                eventInteractive
                events={events}
                firstDay={1}
                headerToolbar={false}
                height={view === 'confirmedMonth' ? 'auto' : undefined}
                initialView="confirmedMonth"
                locale="ko"
                locales={[koLocale]}
                plugins={[dayGridPlugin, timeGridPlugin, listPlugin, classicTheme]}
                ref={calendar}
                timeZone="Asia/Seoul"
                views={calendarViews}
              />
            </div>
          </CalendarItems.Provider> : <p className="confirmed-calendar-loading" role="status">캘린더를 준비하고 있습니다.</p>}
        </section>
        {inspected && <CalendarInspector selection={inspected} onClose={() => setInspected(undefined)} />}
        {loading ? (
          <Card aria-live="polite" className="state-panel state-panel-loading" data-testid="calendar-loading">
            <p>확정 일정을 불러오는 중입니다.</p>
            <span className="skeleton" />
          </Card>
        ) : null}
        {error ? (
          <Card className="state-panel state-panel-error" role="alert">
            <h2 className="section-title">일정을 불러오지 못했습니다</h2>
            <p className="support-text">{error}</p>
            <Button disabled={!range} onClick={retryCurrentRange}>다시 시도</Button>
          </Card>
        ) : null}
        {!loading && !error && range && items.length === 0 ? (
          <Card className="state-panel" data-testid="calendar-empty">
            <h2 className="section-title">확정된 일정이 없습니다</h2>
            <p className="support-text">전원 동의로 확정된 게임 약속만 이곳에 표시됩니다.</p>
            <Link className="button button-secondary" to="/parties">모집 보러 가기</Link>
          </Card>
        ) : null}
      </main>
    </AppShell>
  )
}
