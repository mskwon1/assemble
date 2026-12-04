import type { AvailabilityParticipantStatus } from '../../modules/events/availability'
import { Avatar } from '../ui/avatar'
import { Button } from '../ui/button'
import { Icon } from '../ui/icon'

type Props = {
  participants: readonly AvailabilityParticipantStatus[]
  disabled: boolean
  onRefresh: () => void
}

export function SubmissionRoster({ participants, disabled, onRefresh }: Props) {
  const groups = [
    { label: '미제출', members: participants.filter(person => !person.submitted) },
    { label: '제출 완료', members: participants.filter(person => person.submitted) },
  ]
  // The browser can toggle this native disclosure before React hydrates it.
  return <details className="submission-roster" suppressHydrationWarning>
    <summary><Icon name="people" size={17} />참가자별 제출 현황<Icon name="chevron-down" size={16} /></summary>
    <div className="submission-roster-body">
      {groups.map(({ label, members }) => <section key={label} aria-label={label}>
        <h3>{label}<span>{members.length}명</span></h3>
        {members.length > 0 && <ul>{members.map(({ participationId, member, isHost }) => <li key={participationId}>
          <span aria-hidden="true"><Avatar name={member.displayName} src={member.profileImageUrl ?? undefined} /></span>
          <span className="submission-member-name">{member.displayName}</span>{isHost && <small>나</small>}
        </li>)}</ul>}
      </section>)}
      <Button compact disabled={disabled} onClick={onRefresh} variant="secondary">현황 새로고침</Button>
    </div>
  </details>
}
