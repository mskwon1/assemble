import type { EventSummary } from './service.js'

export type PartyAction =
  | { kind: 'set-period' }
  | { kind: 'input' | 'review-times' | 'manage-input'; roundId: string }
  | { kind: 'respond' | 'manage-proposal' | 'recoordinate'; proposalId: string }
  | { kind: 'transfer'; transferId: string }

export type MemberActionFacts = {
  roundDeadline: Date | null
  submittedAt: Date | null
  allSubmitted: boolean
  proposalDeadline: Date | null
  proposalStart: Date | null
  answer: string | null
  transferId: string | null
}

export function memberActions(event: EventSummary, facts: MemberActionFacts, actorId: string, now: Date): PartyAction[] {
  if (!event.joined || event.phase === 'cancelled') return []
  const actions: PartyAction[] = []
  const host = event.host.id === actorId
  if (event.canSetPeriod && event.recruitmentStatus === 'closed') actions.push({ kind: 'set-period' })
  const roundId = event.currentRoundId
  if (event.phase === 'availability' && roundId && facts.roundDeadline) {
    if (host && facts.allSubmitted) actions.push({ kind: 'review-times', roundId })
    else if (facts.roundDeadline > now && !facts.submittedAt) actions.push({ kind: 'input', roundId })
    else if (host && facts.roundDeadline <= now) actions.push({ kind: 'manage-input', roundId })
  }
  const proposalId = event.currentProposalId
  if (event.phase === 'proposed' && proposalId && facts.proposalDeadline && facts.proposalStart) {
    if (facts.proposalStart <= now && host) actions.push({ kind: 'recoordinate', proposalId })
    else if (facts.proposalStart > now && facts.proposalDeadline <= now && host) actions.push({ kind: 'manage-proposal', proposalId })
    else if (facts.proposalStart > now && facts.proposalDeadline > now && !facts.answer) actions.push({ kind: 'respond', proposalId })
  }
  if (facts.transferId) actions.push({ kind: 'transfer', transferId: facts.transferId })
  return actions
}

export function withMemberActionFacts(eventQuery: string): string {
  return `SELECT s.*, r.deadline_at AS "roundDeadline", mine.submitted_at AS "submittedAt",
    CASE WHEN r.id IS NOT NULL AND s."hostMemberId"=$1 THEN NOT EXISTS (
      SELECT 1 FROM event_participations ep LEFT JOIN availability_responses ar
        ON ar.round_id=r.id AND ar.participation_id=ep.id
      WHERE ep.event_id=s.id AND ep.left_at IS NULL AND ar.submitted_at IS NULL
    ) ELSE false END AS "allSubmitted",
    pr.deadline_at AS "proposalDeadline", pr.starts_at AS "proposalStart", response.answer, t.id AS "transferId"
    FROM (${eventQuery}) s
    LEFT JOIN availability_rounds r ON s.joined AND s.phase='availability' AND r.event_id=s.id
      AND r.id=s."currentRoundId" AND r.closed_at IS NULL
    LEFT JOIN availability_responses mine ON mine.round_id=r.id AND mine.participation_id=s."actorParticipationId"::uuid
    LEFT JOIN event_schedule_proposals pr ON s.joined AND s.phase='proposed' AND pr.event_id=s.id
      AND pr.id=s."currentProposalId" AND pr.status='pending'
    LEFT JOIN proposal_responses response ON response.proposal_id=pr.id AND response.participation_id=s."actorParticipationId"::uuid
    LEFT JOIN event_host_transfers t ON t.event_id=s.id AND t.status='pending' AND s.phase<>'cancelled'
      AND t.from_member_id=s."hostMemberId" AND t.to_participation_id=s."actorParticipationId"::uuid
    ORDER BY s."createdAt" DESC`
}
