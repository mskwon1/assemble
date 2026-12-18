import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { findPartyCard, partyShareMetadata, publicCard } from '../src/modules/discord/party-share.server'
import { shareImageResponse } from '../src/modules/discord/share-image.server'
import { execute, installOAuthFixture, query } from './helpers/oauth-fixture'

const row = {
  name: '게임 <&> 타이틀', guild: '600000000000123456', icon: 'ac'.repeat(16), server: '테스트',
  phase: 'final', status: 'closed', mode: 'open', count: 3, capacity: 4, minutes: 120,
  appId: 413150, imageUrl: null, period: 'month', start: new Date('2026-12-31T15:00Z'),
  end: new Date('2027-01-31T15:00Z'), final: new Date('2027-01-16T11:00Z'),
} as const

it('formats each stage and removes all timing from invite-only cards, including their version', () => {
  for (const [phase, status, label] of [
    ['uncoordinated', 'open', '모집 중'], ['uncoordinated', 'closed', '모집 마감'],
    ['availability', 'closed', '시간 조율 중'], ['proposed', 'closed', '일정 동의 중'],
    ['final', 'open', '추가 모집'], ['final', 'closed', '일정 확정'],
  ] as const) {
    expect(publicCard({ ...row, phase, status })).toMatchObject({ status: label })
  }
  expect(publicCard(row)).toMatchObject({ date: expect.stringContaining('20:00'), duration: '2시간' })
  expect(publicCard({ ...row, phase: 'uncoordinated', period: 'undecided', server: row.guild }))
    .toMatchObject({ date: '일정 미정', server: 'Discord 서버' })
  const hidden = publicCard({ ...row, mode: 'invite' })
  expect(hidden).toMatchObject({ date: null, duration: null })
  expect(hidden).toEqual(publicCard({ ...row, mode: 'invite', minutes: 480, final: null, start: null, end: null }))
  expect(publicCard({ ...row, phase: 'cancelled' })).toBe('cancelled')
})

describe('shared recruitment previews', () => {
  installOAuthFixture()
  afterEach(() => { vi.unstubAllGlobals() })
  const fallback = readFileSync('src/assets/brand/invitation-share.png')
  const icon = readFileSync('src/assets/brand/fox-favicon.png')

  async function seed() {
    await execute(`INSERT INTO "user" (id,name,email) VALUES ('og','Host','og@example.invalid')`)
    await execute("INSERT INTO members(auth_user_id,discord_subject,display_name) VALUES('og','100000000000000601','숨은방장')")
    await execute("INSERT INTO steam_games(app_id,name) VALUES(30217591,'별빛 <&> 모험') ON CONFLICT (app_id) DO UPDATE SET image_url=NULL")
    const [party] = await query<{ id: string }>(`INSERT INTO events(game_app_id,host_member_id,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes,description)
      SELECT 30217591,id,'month','2027-01-01 00:00+09','2027-02-01 00:00+09',2,4,120,'숨은설명' FROM members WHERE auth_user_id='og' RETURNING id`)
    const id = party!.id
    await execute('INSERT INTO event_participations(event_id,member_id) SELECT id,host_member_id FROM events WHERE id=$1', [id])
    return id
  }

  it('rechecks the current public projection before serving a cached image and drops stale links', async () => {
    const id = await seed()
    const meta = await partyShareMetadata(id)
    expect(meta.content).toContain('1/4명 · 2027년 1월 · 2시간')
    expect(JSON.stringify(meta)).not.toMatch(/숨은|100000000000000601|steamstatic|discordapp/)
    const filename = meta.imagePath!.slice('/share/'.length)
    const fetcher = vi.fn(async () => new Response(new Uint8Array(icon)))
    vi.stubGlobal('fetch', fetcher)
    const get = await shareImageResponse(filename, false)
    const bytes = Buffer.from(await get.arrayBuffer())
    expect(bytes.equals(fallback)).toBe(false)
    const image = PNG.sync.read(bytes)
    expect([image.width, image.height]).toEqual([1200, 630])
    const head = await shareImageResponse(filename, true)
    expect(head.body).toBeNull()
    expect(head.headers.get('content-length')).toBe(String(bytes.length))
    expect(fetcher).toHaveBeenCalledTimes(1)
    await execute("UPDATE events SET recruitment_mode='invite' WHERE id=$1", [id])
    const invite = await partyShareMetadata(id)
    expect(invite.content).toContain('초대 모집')
    expect(invite.content).not.toMatch(/2027|2시간/)
    expect(invite.version).not.toEqual(meta.version)
    const stale = async () => Buffer.from(await (await shareImageResponse(filename, false)).arrayBuffer()).equals(fallback)
    expect(await stale()).toBe(true)
    await execute("UPDATE events SET phase='cancelled',recruitment_status='closed',cancelled_at=now() WHERE id=$1", [id])
    expect((await partyShareMetadata(id)).content).toBe('취소된 모집입니다.')
    await execute('UPDATE events SET removed_at=now(),removed_by_member_id=host_member_id WHERE id=$1', [id])
    expect(await findPartyCard(id)).toBeNull()
    expect(await stale()).toBe(true)
    expect(await partyShareMetadata(id)).toEqual(await partyShareMetadata('invalid'))
  })

  it('degrades to a branded poster for disallowed hosts, oversized images and failed downloads', async () => {
    const id = await seed()
    const fetcher = vi.fn(async () => new Response(new Uint8Array(2100000)))
    vi.stubGlobal('fetch', fetcher)
    async function poster(url: string) {
      await execute('UPDATE steam_games SET image_url=$1 WHERE app_id=30217591', [url])
      const filename = (await partyShareMetadata(id)).imagePath!.slice('/share/'.length)
      return Buffer.from(await (await shareImageResponse(filename, false)).arrayBuffer())
    }
    const branded = await poster('https://shared.fastly.steamstatic.com.invalid/large.png')
    expect(fetcher).not.toHaveBeenCalled()
    expect(branded.equals(fallback)).toBe(false)
    expect((await poster('https://shared.fastly.steamstatic.com/large.png')).equals(branded)).toBe(true)
    expect(fetcher).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ redirect: 'error' }))
    fetcher.mockRejectedValueOnce(new Error('offline'))
    expect((await poster('https://shared.fastly.steamstatic.com/offline.png')).equals(branded)).toBe(true)
    await execute('UPDATE steam_games SET image_url=NULL WHERE app_id=30217591')
  })
})
