import { Link } from '@tanstack/react-router'
import type { PartyAction } from '../../modules/events/member-actions'
import { Icon, type IconName } from '../ui/icon'
import type { KstPeriodDefaults } from './party-date'
import { SetPeriodDialog } from './set-period-dialog'

const labels = {
  'set-period': ['calendar', '기간 정하기', '참가자가 가능한 시간을 입력할 플레이 기간을 선택합니다.'],
  input: ['clock', '가능한 시간 입력', '함께 플레이할 수 있는 구간을 선택합니다.'],
  'review-times': ['calendar', '공통 시간 확인', '모두 제출했습니다. 시간이 겹치는지 확인합니다.'],
  'manage-input': ['clock', '입력 기한 변경', '시간을 제출하지 못한 참가자가 있습니다.'],
  respond: ['calendar', '제안된 일정 확인', '시간을 확인하고 동의하거나 다시 조율할 수 있습니다.'],
  'manage-proposal': ['clock', '동의 기한 변경', '응답 기한이 지나 일정 동의를 다시 받아야 합니다.'],
  recoordinate: ['calendar', '일정 다시 조율', '제안한 시작 시간이 지났습니다.'],
  transfer: ['people', '방장 양도 요청 확인', '방장 역할을 맡을지 응답합니다.'],
} satisfies Record<PartyAction['kind'], [IconName, string, string]>

type Props = { eventId: string; actions?: readonly PartyAction[]; defaults: KstPeriodDefaults; disabled: boolean }

export function PartyNextActions({ eventId, actions, defaults, disabled }: Props) {
  if (!actions?.length) return null
  return <section className="party-next-actions" aria-label="내가 할 일">
    {actions.map(action => {
      const [icon, label, hint] = labels[action.kind]
      const body = <><span className="party-task-icon"><Icon name={icon} size={19} /></span>
        <span className="party-task-copy"><strong>{label}</strong><span>{hint}</span></span>
        <Icon name="arrow-right" size={18} /></>
      if (action.kind === 'set-period') return <SetPeriodDialog key={action.kind} closed defaults={defaults} disabled={disabled} eventId={eventId} trigger={body} />
      const props = { className: 'party-task-row', 'aria-label': label }
      if ('roundId' in action) return <Link {...props} key={action.kind} to="/parties/$eventId/availability" params={{ eventId }} search={{ roundId: action.roundId }}
        hash={action.kind === 'manage-input' ? 'availability-management' : action.kind === 'review-times' ? 'common-times' : undefined}>{body}</Link>
      if ('proposalId' in action) return <Link {...props} key={action.kind} to="/parties/$eventId/proposals/$proposalId" params={{ eventId, proposalId: action.proposalId }}>{body}</Link>
      return <Link {...props} key={action.kind} to="/parties/$eventId/transfers/$transferId" params={{ eventId, transferId: action.transferId }}>{body}</Link>
    })}
  </section>
}
