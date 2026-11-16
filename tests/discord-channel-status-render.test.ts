import { describe, expect, it } from 'vitest'
import { renderChannelStatus } from '../src/modules/discord-channel-status/render.js'

const snapshot = { eventId: 'event/1', gameName: '@bad *name*', phase: 'availability' as const, recruitmentStatus: 'closed' as const, deadlineAt: '2099-01-01T12:00:00.000Z', enabled: true, participants: [{ discordId: '12345678901234567', submitted: true }, { discordId: '23456789012345678', submitted: false }] }

describe('channel status renderer', () => {
  it('renders submitted state only and notifies only pending participants on the initial live message', () => {
    const result = renderChannelStatus(snapshot, { publicOrigin: 'https://game-schedule.example', notify: true, now: new Date('2099-01-01T00:00:00.000Z') })
    expect(result).toMatchObject({ ok: true, message: { allowed_mentions: { parse: [], users: ['23456789012345678'] }, components: [{ components: [{ style: 5, url: 'https://game-schedule.example/parties/event%2F1/availability' }] }] } })
    if (!result.ok) throw new Error('renderer unexpectedly failed')
    expect(result.message.content).toContain('응답 완료 1/2명')
    expect(result.message.content).not.toContain('시간 없음')
    expect(result.message.content).toContain('@\u200bbad')
  })

  it('keeps mention markup visible but never re-notifies on an edit', () => {
    const result = renderChannelStatus(snapshot, { publicOrigin: 'https://game-schedule.example', now: new Date('2099-01-01T00:00:00.000Z') })
    expect(result).toMatchObject({ ok: true, message: { allowed_mentions: { parse: [] } } })
  })

  it('shows a detail link without participant identities after the request is no longer live', () => {
    const result = renderChannelStatus({ ...snapshot, phase: 'final' }, { publicOrigin: 'https://game-schedule.example' })
    expect(result).toMatchObject({ ok: true, message: { components: [{ components: [{ label: '모집 보기', url: 'https://game-schedule.example/parties/event%2F1' }] }], allowed_mentions: { parse: [] } } })
    if (!result.ok) throw new Error('renderer unexpectedly failed')
    expect(result.message.content).not.toContain('<@')
  })

  it('keeps response status after an availability deadline but removes the input action and notification', () => {
    const result = renderChannelStatus(snapshot, { publicOrigin: 'https://game-schedule.example', notify: true, now: new Date('2100-01-01T00:00:00.000Z') })
    expect(result).toMatchObject({ ok: true, message: { allowed_mentions: { parse: [] }, components: [{ components: [{ label: '모집 보기' }] }] } })
    if (!result.ok) throw new Error('renderer unexpectedly failed')
    expect(result.message.content).toContain('응답 완료')
    expect(result.message.content).toContain('<@12345678901234567>')
  })

  it('removes identities and controls after publication is disabled', () => {
    const result = renderChannelStatus({ ...snapshot, enabled: false, participants: [{ discordId: 'invalid', submitted: false }] }, { publicOrigin: 'not a URL' })
    expect(result).toEqual({ ok: true, message: { content: '이 모집의 Discord 응답 현황 공유가 중지됐어요.', components: [], allowed_mentions: { parse: [] } } })
  })

  it('rejects unsafe participant identities and more than forty participants', () => {
    expect(renderChannelStatus({ ...snapshot, participants: [{ discordId: 'not-a-discord-id', submitted: false }] }, { publicOrigin: 'https://game-schedule.example' })).toEqual({ ok: false, code: 'invalid_discord_identity' })
    expect(renderChannelStatus({ ...snapshot, participants: Array.from({ length: 41 }, () => ({ discordId: '12345678901234567', submitted: false })) }, { publicOrigin: 'https://game-schedule.example' })).toEqual({ ok: false, code: 'participant_limit_exceeded' })
  })

  it('supports exactly forty participants and bounds an escaped hostile game title', () => {
    const participants = Array.from({ length: 40 }, (_, index) => ({ discordId: `12345678901234567${String(index).padStart(2, '0')}`, submitted: index % 2 === 0 }))
    const result = renderChannelStatus({ ...snapshot, gameName: '@*`_~>|'.repeat(400), participants }, { publicOrigin: 'https://game-schedule.example', now: new Date('2099-01-01T00:00:00.000Z') })
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('renderer unexpectedly failed')
    expect(result.message.content.length).toBeLessThanOrEqual(2_000)
    expect(result.message.content).not.toContain('@*')
  })

  it('does not leave an input action after recruitment reopens even when the old phase is availability', () => {
    const result = renderChannelStatus({ ...snapshot, recruitmentStatus: 'open' }, { publicOrigin: 'https://game-schedule.example', now: new Date('2099-01-01T00:00:00.000Z') })
    expect(result).toMatchObject({ ok: true, message: { allowed_mentions: { parse: [] }, components: [{ components: [{ label: '모집 보기' }] }] } })
    if (!result.ok) throw new Error('renderer unexpectedly failed')
    expect(result.message.content).not.toContain('<@')
  })
})
