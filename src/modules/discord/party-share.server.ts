import { createHash } from 'node:crypto'
import { Pool } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { guildIconUrl } from '../../lib/guild-icon.js'
import { partyDestination } from '../../lib/enrollment.js'
import { gameCoverSource } from '../games/game-cover.js'
import { durationLabel } from '../events/availability-duration.js'
import { playPeriodLabel } from '../events/play-period-label.js'
import { recruitmentModeLabel, type RecruitmentMode } from '../events/recruitment-mode.js'
import { takeText } from './text.js'

type Row = {
  guild: string | null; icon: string | null; server: string | null
  name: string; appId: number; imageUrl: string | null
  phase: 'uncoordinated' | 'availability' | 'proposed' | 'final' | 'cancelled'
  status: 'open' | 'closed'; mode: RecruitmentMode; count: number; capacity: number
  period: 'undecided' | 'day' | 'week' | 'month' | null; start: Date | null; end: Date | null
  final: Date | null; minutes: number | null
}

function state(row: Row) {
  if (row.phase === 'final') return row.status === 'open' ? '추가 모집' : '일정 확정'
  if (row.phase === 'availability') return '시간 조율 중'
  if (row.phase === 'proposed') return '일정 동의 중'
  return row.status === 'open' ? '모집 중' : '모집 마감'
}

function when(row: Row) {
  if (row.phase === 'final' && row.final) return row.final.toLocaleString('ko-KR', {
    month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul',
  })
  return row.period && row.period !== 'undecided' && row.start && row.end
    ? playPeriodLabel({ kind: row.period, startsAt: row.start, endsAt: row.end }) : '일정 미정'
}

function plain(value: string, limit: number) {
  return takeText(value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim(), limit)
}

export function publicCard(row: Row) {
  if (row.phase === 'cancelled') return 'cancelled' as const
  const server = plain(row.server ?? '', 80)
  const card = {
    game: plain(row.name, 160) || '게임 약속',
    server: server && server !== row.guild ? server : 'Discord 서버',
    icon: guildIconUrl(row.guild, row.icon),
    cover: gameCoverSource(row) ?? null,
    status: state(row),
    mode: recruitmentModeLabel(row.mode),
    players: row.count + '/' + row.capacity + '명',
    date: row.mode === 'open' ? when(row) : null,
    duration: row.mode === 'open' && row.minutes ? durationLabel(row.minutes) : null,
  }
  const version = createHash('sha256').update('recruit-v1:' + JSON.stringify(card)).digest('hex').slice(0, 16)
  return { ...card, version }
}

export type PartyCardData = Exclude<ReturnType<typeof publicCard>, string>

// No member details or free text from the recruitment. Gate times in SQL as well
// as in the presentation layer, including the final proposal for invite parties.
export async function findPartyCard(id: string) {
  if (!partyDestination('/parties/' + id)) return null
  const pool = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }), connectionTimeoutMillis: 3000, query_timeout: 3000 })
  try {
    const { rows: [row] } = await pool.query<Row>(`SELECT w.guild_id AS guild, w.icon_hash AS icon, w.name AS server,
      g.name, g.app_id AS "appId", g.image_url AS "imageUrl", e.phase, e.recruitment_mode AS mode,
      e.recruitment_status AS status, e.capacity,
      (SELECT count(*)::int FROM event_participations WHERE event_id=e.id AND left_at IS NULL) AS count,
      CASE WHEN e.recruitment_mode='open' THEN e.period_kind END AS period,
      CASE WHEN e.recruitment_mode='open' THEN e.period_starts_at END AS start,
      CASE WHEN e.recruitment_mode='open' THEN e.period_ends_at END AS "end",
      CASE WHEN e.recruitment_mode='open' THEN e.duration_minutes END AS minutes,
      p.starts_at AS final
      FROM events e JOIN guild_workspaces w ON w.id=e.workspace_id
      JOIN game_catalog g ON g.app_id=e.game_app_id
      LEFT JOIN event_schedule_proposals p ON e.recruitment_mode='open' AND p.id=e.current_proposal_id
        AND p.event_id=e.id AND p.status='final'
      WHERE e.id=$1 AND e.removed_at IS NULL`, [id])
    return row ? publicCard(row) : null
  } finally { await pool.end() }
}

export async function partyShareMetadata(id: string) {
  const card = await findPartyCard(id).catch(() => null)
  if (!card || card === 'cancelled') return {
    title: '모집 보기 - 어셈블',
    content: card === 'cancelled' ? '취소된 모집입니다.' : 'Discord 서버 친구들과 게임할 시간을 맞춰 보세요.',
    alt: '어셈블 게임 약속', imagePath: null, version: null,
  }
  const content = [card.server, card.mode, card.status, card.players, card.date, card.duration].filter(Boolean).join(' · ')
  return {
    title: card.game + ' ' + (card.status === '모집 중' ? '함께할 사람 모집합니다' : card.status) + ' - 어셈블',
    content, alt: card.game + ' · ' + content, imagePath: '/share/recruit-' + id + '-' + card.version + '.png', version: card.version,
  }
}
