import { useId } from 'react'
import { Icon } from '../ui/icon'
import type { Party } from './party-ui'

const steps = ['조율 전', '시간 입력', '일정 동의', '확정'] as const
const positions = { uncoordinated: 0, availability: 1, proposed: 2, final: 3 } as const

export function scheduleLabel(phase: Party['phase']): string {
  if (phase === 'availability') return '시간 입력 중'
  if (phase === 'proposed') return '일정 동의 중'
  if (phase === 'final') return '일정 확정'
  if (phase === 'cancelled') return '전체 취소'
  return '조율 전'
}

export function PartyProgress({ party, compact = false }: { party: Party; compact?: boolean }) {
  const labelId = useId()
  if (party.phase === 'cancelled') return <p className="party-progress-cancelled">전체 취소</p>
  const current = positions[party.phase]
  const waiting = current === 0 && party.recruitmentStatus === 'closed' && party.period.kind === 'undecided'
  const currentLabel = waiting ? '기간 지정 대기' : scheduleLabel(party.phase)
  return <div className="party-schedule">
    <span className="party-schedule-label" id={labelId}>일정 조율</span>
    <ol aria-labelledby={labelId} className={`party-progress${compact ? ' party-progress-mini' : ''}`}>
      {steps.map((step, index) => <li key={step} aria-current={index === current ? 'step' : undefined} data-state={index < current ? 'done' : index === current ? 'current' : 'next'}>
        <span className="progress-track" aria-hidden="true"><i /></span>
        <span className="progress-step-label">{index < current && !compact ? <Icon name="check" size={13} /> : null}{index === current ? currentLabel : step}</span>
      </li>)}
    </ol>
  </div>
}
