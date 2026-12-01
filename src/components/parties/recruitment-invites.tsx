import { useRef, useState } from 'react'
import type { RecruitmentInviteList, RecruitmentInvitationState } from '../../modules/events/invitations.server.js'
import { inviteRecruitmentMember, searchGuildInvitees, sendGuildInvite } from '../../server/events.functions'
import { Button } from '../ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'

function GuildInviteSearch({ eventId, disabled }: { eventId: string; disabled: boolean }) {
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<readonly { subject: string; displayName: string }[]>([])
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  const [pending, setPending] = useState(false)
  const command = useRef<string | undefined>(undefined)

  async function search() {
    setPending(true); setLink(''); setPeople([]); setSubject(''); setMessage('')
    try {
      const result = await searchGuildInvitees({ data: { eventId, query: query.trim() } })
      if (!result.ok) { setMessage(result.message); return }
      setPeople(result.value); setSubject(result.value[0]?.subject ?? '')
      if (!result.value.length) setMessage('해당 이름으로 초대할 수 있는 서버 멤버가 없습니다.')
      command.current = undefined
    } catch { setMessage('서버 검색에 실패했습니다. 다시 시도하십시오.') }
    finally { setPending(false) }
  }

  async function invite() {
    if (!subject) return
    setPending(true); setMessage(''); setLink('')
    try {
      command.current ??= crypto.randomUUID()
      const result = await sendGuildInvite({ data: { eventId, subject, commandId: command.current } })
      if (!result.ok) { setMessage(result.message); return }
      if (result.value.kind === 'link') {
        setLink(result.value.url)
        setMessage('선택한 친구에게 이 링크를 직접 보내 주십시오. 해당 Discord 계정으로 로그인하면 이 모집으로 연결됩니다.')
      } else setMessage('선택한 친구의 Discord DM으로 초대를 요청했습니다.')
    } catch { setMessage('초대를 처리하지 못했습니다. 다시 시도하십시오.') }
    finally { setPending(false) }
  }

  return <section aria-label="Discord 서버 멤버 초대" className="stack-small">
    <h3 className="field-label">Discord 서버에서 찾기</h3>
    <form className="stack-small" onSubmit={e => { e.preventDefault(); if (!disabled && !pending && query.trim()) void search() }}>
      <label className="field"><span className="field-label">서버 멤버 이름 또는 Discord ID</span>
        <input className="field-input" value={query} maxLength={100} disabled={disabled || pending} onChange={e => {
          setQuery(e.target.value); setPeople([]); setSubject(''); setLink(''); setMessage('')
        }} /></label>
      <Button type="submit" disabled={disabled || pending || !query.trim()} variant="secondary">서버 멤버 검색</Button>
    </form>
    {people.length > 0 ? <><label className="field"><span className="field-label">초대할 서버 멤버</span>
      <select className="field-input" disabled={disabled || pending} value={subject} onChange={e => {
        setSubject(e.target.value); setLink(''); setMessage(''); command.current = undefined
      }}>{people.map(p => <option key={p.subject} value={p.subject}>{p.displayName} · {p.subject}</option>)}</select></label>
      <Button disabled={disabled || pending} onClick={() => void invite()}>선택한 멤버 초대</Button></> : null}
    {message ? <p role="status">{message}</p> : null}
    {link ? <><input className="field-input" aria-label="친구에게 보낼 초대 링크" readOnly value={link} onFocus={e => e.target.select()} />
      <Button variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); setMessage('초대 링크를 복사했습니다.') } catch { setMessage('위 링크를 선택해 복사하십시오.') } }}>초대 링크 복사</Button></> : null}
  </section>
}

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
      setError('초대할 친구를 다시 선택하십시오.')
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
      setError('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.')
    } finally {
      setPending(false)
    }
  }

  return <section aria-label="친구 초대" className="stack-small">
    <div className="stack-small">
      <h2 className="section-title">친구 초대</h2>
      <p className="support-text">서버에 있는 친구를 이름이나 Discord ID로 찾아 초대할 수 있습니다. DM 수신을 확인한 친구에게는 봇이 초대를 보내고, 다른 친구에게는 방장이 초대 링크를 전달합니다. 초대는 자리를 예약하지 않습니다.</p>
    </div>
    {invites.candidates.length > 0 ? <Dialog onOpenChange={close} open={open}>
      <Button disabled={disabled || pending} onClick={() => setOpen(true)} variant="secondary">친구 초대하기</Button>
      {open ? <DialogContent>
        <DialogTitle className="section-title">친구에게 모집 초대 보내기</DialogTitle>
        <DialogDescription className="support-text">친구는 DM의 모집 링크에서 최신 모집 상태를 확인한 뒤 직접 참가합니다.</DialogDescription>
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
    </Dialog> : <p className="support-text">지금 봇 DM으로 초대할 친구가 없습니다.</p>}
    {openForInvites ? <GuildInviteSearch disabled={disabled} eventId={eventId} /> : null}
    {invites.invitations.length > 0 ? <div className="stack-small">
      <h3 className="field-label">보낸 초대</h3>
      <ul className="participant-list">
        {invites.invitations.map((invitation) => <li key={invitation.memberId}><span>{invitation.displayName}</span><span className="support-text">{stateLabel(invitation.state)}</span></li>)}
      </ul>
    </div> : null}
  </section>
}
