import { useRef, useState } from 'react'
import { Avatar } from '../ui/avatar'
import { Button } from '../ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'

export type HostTransferCandidate = {
  readonly participationId: string
  readonly memberId: string
  readonly displayName: string
  readonly profileImageUrl: string | null
}

export type PendingHostTransfer = {
  readonly transferId: string
  readonly targetParticipationId: string
  readonly targetMemberId: string
  readonly targetDisplayName: string
  readonly createdAt: string
}

export function HostTransferControls({
  candidates,
  disabled,
  onRequest,
  pendingTransfer,
}: {
  readonly candidates: readonly HostTransferCandidate[]
  readonly disabled: boolean
  readonly onRequest: (targetParticipationId: string, commandId: string) => Promise<true | string>
  readonly pendingTransfer: PendingHostTransfer | null
}) {
  const [open, setOpen] = useState(false)
  const [targetParticipationId, setTargetParticipationId] = useState(candidates[0]?.participationId ?? '')
  const [error, setError] = useState<string>()
  const [submitting, setSubmitting] = useState(false)
  const command = useRef<{ readonly targetParticipationId: string; readonly id: string } | undefined>(undefined)
  const target = candidates.find((candidate) => candidate.participationId === targetParticipationId)

  function selectTarget(value: string) {
    command.current = undefined
    setError(undefined)
    setTargetParticipationId(value)
  }

  async function submit() {
    if (!target) {
      setError('방장을 맡을 참가자를 선택하십시오.')
      return
    }
    if (command.current?.targetParticipationId !== target.participationId) command.current = { targetParticipationId: target.participationId, id: crypto.randomUUID() }
    const attempt = command.current
    setSubmitting(true)
    setError(undefined)
    try {
      const result = await onRequest(target.participationId, attempt.id)
      if (result === true) {
        setOpen(false)
        command.current = undefined
      } else setError(result)
    } catch {
      setError('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.')
    } finally {
      setSubmitting(false)
    }
  }

  if (candidates.length === 0) return <section className="state-panel state-panel-loading"><h2 className="section-title">방장을 넘길 참가자가 없습니다</h2><p className="support-text">현재 혼자 참여 중입니다. 불참해야 한다면 전체 취소를 사용해 약속이 방장 없이 남지 않게 해 주십시오.</p></section>

  return <section className="stack-small" aria-label="방장 양도">
    {pendingTransfer ? <p className="state-panel state-panel-loading">{pendingTransfer.targetDisplayName}님이 방장 요청에 응답하면 그때 권한이 바뀝니다. 그전까지는 현재 방장이 관리합니다.</p> : null}
    <Dialog onOpenChange={(nextOpen) => { if (!submitting && !disabled) setOpen(nextOpen) }} open={open}>
      <Button disabled={disabled || submitting} onClick={() => setOpen(true)} variant="secondary">방장 넘기기</Button>
      <DialogContent>
        <DialogTitle className="section-title">방장을 넘기시겠습니까?</DialogTitle>
        <DialogDescription className="support-text">선택한 참가자가 수락하기 전까지 현재 방장이 권한과 책임을 유지합니다. 수락하면 현재 방장은 일반 참가자로 남습니다.</DialogDescription>
        {pendingTransfer ? <p className="support-text">새 요청을 보내면 {pendingTransfer.targetDisplayName}님에게 보낸 이전 요청은 종료됩니다.</p> : null}
        <label className="field" htmlFor="host-transfer-target"><span className="field-label">다음 방장</span><select className="field-input" disabled={submitting} id="host-transfer-target" onChange={(event) => selectTarget(event.target.value)} value={targetParticipationId}>{candidates.map((candidate) => <option key={candidate.participationId} value={candidate.participationId}>{candidate.displayName}</option>)}</select></label>
        {target ? <div className="party-host"><Avatar name={target.displayName} src={target.profileImageUrl ?? undefined} /><span>{target.displayName}님에게 요청합니다.</span></div> : null}
        {error ? <p className="field-error" role="alert">{error}</p> : null}
        <div className="dialog-actions"><DialogClose className="button button-secondary">돌아가기</DialogClose><Button disabled={submitting} onClick={() => void submit()}>{submitting ? '요청 중' : '양도 요청 보내기'}</Button></div>
      </DialogContent>
    </Dialog>
  </section>
}
