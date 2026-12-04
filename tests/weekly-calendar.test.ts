import { expect, it } from 'vitest'
import { weeklyEvents } from '../src/components/scheduling/calendar-days'
import type { ConfirmedSchedule } from '../src/modules/events/calendar'

function appointment(eventId: string, startsAt: string, endsAt: string): ConfirmedSchedule {
  return {
    eventId, startsAt, endsAt, proposalId: eventId, game: { appId: 1, name: eventId, imageUrl: null },
    host: { displayName: '방장', profileImageUrl: null }, activeParticipantCount: 2, minimum: 2, maximum: 4, viewerJoined: true,
  }
}

it('clips overnight blocks to the visible Korean day while preserving each original appointment', () => {
  const overnight = appointment('밤샘', '2026-12-06T23:00:00+09:00', '2026-12-07T01:00:00+09:00')
  const atMidnight = appointment('자정', '2026-12-07T00:00:00+09:00', '2026-12-07T02:00:00+09:00')
  const after = appointment('이후', '2026-12-07T02:00:00+09:00', '2026-12-07T03:00:00+09:00')
  const events = weeklyEvents([overnight, atMidnight, after], '2026-12-07', '2026-12-14', true)
  expect(events).toHaveLength(2)
  expect(events[0]).toMatchObject({
    start: '2026-12-06T15:00:00.000Z', end: '2026-12-06T17:00:00.000Z', title: '겹친 일정 2건',
    block: { day: '2026-12-07', items: [overnight, atMidnight] },
  })
  expect(events[1]?.block.items).toEqual([after])
})

it('does not carry an appointment ending at midnight into the new day', () => {
  const before = appointment('이전', '2026-12-31T23:00:00+09:00', '2027-01-01T00:00:00+09:00')
  const after = appointment('다음', '2027-01-01T00:00:00+09:00', '2027-01-01T00:30:00+09:00')
  const events = weeklyEvents([before, after], '2026-12-31', '2027-01-02', false)
  expect(events.map(event => event.block)).toEqual([
    { day: '2026-12-31', items: [before] }, { day: '2027-01-01', items: [after] },
  ])
})
