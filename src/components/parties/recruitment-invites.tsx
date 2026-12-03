import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import type { RecruitmentInviteList, RecruitmentInvitationState } from '../../modules/events/invitations.server.js'
import { Icon } from '../ui/icon'
import { Button } from '../ui/button'
import { RecruitmentInviteDialog } from './recruitment-invite-dialog'

export type RecruitmentInvites = RecruitmentInviteList

function stateLabel(state: RecruitmentInvitationState): string {
  if (state === 'link') return '링크 발급'
  if (state === 'pending') return '발송 대기'
  if (state === 'paused') return '발송 보류'
  if (state === 'delivered') return '발송 완료'
  if (state === 'failed') return '발송 실패'
  if (state === 'cancelled') return '초대 종료'
  return '상태 확인 중'
}

export function RecruitmentInvites({
  disabled,
  eventId,
  invites,
  openForInvites = true,
}: {
  readonly openForInvites?: boolean
  readonly disabled: boolean
  readonly eventId: string
  readonly invites: RecruitmentInvites
}) {
  const [open, setOpen] = useState(false)
  const router = useRouter()

  function close(refresh: boolean) {
    setOpen(false)
    if (refresh) void router.invalidate().catch(() => {})
  }

  return <section aria-label="친구 초대" className="stack-small">
    <h2 className="section-title">친구 초대</h2>
    {openForInvites && <Button disabled={disabled} onClick={() => setOpen(true)} variant="secondary"><Icon name="invite" size={18} />친구 초대하기</Button>}
    {openForInvites && open && <RecruitmentInviteDialog candidates={invites.candidates} eventId={eventId} onClose={close} />}
    {invites.invitations.length > 0 ? <div className="stack-small">
      <h3 className="field-label">보낸 초대</h3>
      <ul className="participant-list">
        {invites.invitations.map((invitation) => <li key={invitation.memberId}><span>{invitation.displayName}</span><span className="support-text">{stateLabel(invitation.state)}</span></li>)}
      </ul>
    </div> : null}
  </section>
}
