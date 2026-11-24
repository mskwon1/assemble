import { useRef, useState } from 'react'
import type { RecruitmentInviteList, RecruitmentInvitationState } from '../../modules/events/invitations.server.js'
import { inviteRecruitmentMember } from '../../server/events.functions'
import { Button } from '../ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'

export type RecruitmentInvites = RecruitmentInviteList

function stateLabel(state: RecruitmentInvitationState): string {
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
}: {
  readonly disabled: boolean
  readonly eventId: string
  readonly invites: RecruitmentInvites
}) {
  const [open, setOpen] = useState(false)
  const [targetMemberId, setTargetMemberId] = useState(invites.candidates[0]?.memberId ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const command = useRef<{ readonly id: string; readonly targetMemberId: string } | undefined>(undefined)
  const target = invites.candidates.find((candidate) => candidate.memberId === targetMemberId)

  function close(nextOpen: boolean) {
    if (!pending) setOpen(nextOpen)
  }

  function selectTarget(nextTargetMemberId: string) {
    command.current = undefined
    setTargetMemberId(nextTargetMemberId)
    setError(undefined)
  }

  async function submit() {
    if (!target) {
      setError('초대할 친구를 다시 선택해 주세요.')
      return
    }
    if (command.current?.targetMemberId !== target.memberId) command.current = { id: crypto.randomUUID(), targetMemberId: target.memberId }
    setPending(true)
    setError(undefined)
    try {
      const response = await inviteRecruitmentMember({ data: { commandId: command.current.id, eventId, targetMemberId: target.memberId } })
      if (!response.ok) {
        setError(response.message)
        return
      }
      window.location.reload()
    } catch {
      setError('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도해 주세요.')
    } finally {
      setPending(false)
    }
  }

  return <section aria-label="친구 초대" className="stack-small">
    <div className="stack-small">
      <h2 className="section-title">친구 초대</h2>
      <p className="support-text">선택한 친구에게만 방장 멘션과 모집 링크가 담긴 Discord DM을 보내요. 초대는 참가 자리를 미리 잡아 두지 않아요.</p>
    </div>
    {invites.candidates.length > 0 ? <Dialog onOpenChange={close} open={open}>
      <Button disabled={disabled || pending} onClick={() => setOpen(true)} variant="secondary">친구 초대하기</Button>
      {open ? <DialogContent>
        <DialogTitle className="section-title">친구에게 모집 초대 보내기</DialogTitle>
        <DialogDescription className="support-text">친구는 DM의 모집 링크에서 최신 모집 상태를 확인한 뒤 직접 참가해요.</DialogDescription>
        <label className="field" htmlFor="recruitment-invite-target">
          <span className="field-label">초대할 친구</span>
          <select className="field-input" disabled={pending} id="recruitment-invite-target" onChange={(event) => selectTarget(event.target.value)} value={targetMemberId}>
            {invites.candidates.map((candidate) => <option key={candidate.memberId} value={candidate.memberId}>{candidate.displayName}</option>)}
          </select>
        </label>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
        <div className="dialog-actions">
          <DialogClose className="button button-secondary">돌아가기</DialogClose>
          <Button disabled={pending || !target} onClick={() => void submit()}>{pending ? '보내는 중' : 'Discord DM 보내기'}</Button>
        </div>
      </DialogContent> : null}
    </Dialog> : <p className="support-text">지금 초대할 수 있는 친구가 없어요. Discord 수신 준비를 마치지 않았거나 이미 참가 또는 초대를 받았을 수 있어요.</p>}
    {invites.invitations.length > 0 ? <div className="stack-small">
      <h3 className="field-label">보낸 초대</h3>
      <ul className="participant-list">
        {invites.invitations.map((invitation) => <li key={invitation.memberId}><span>{invitation.displayName}</span><span className="support-text">{stateLabel(invitation.state)}</span></li>)}
      </ul>
    </div> : null}
  </section>
}
