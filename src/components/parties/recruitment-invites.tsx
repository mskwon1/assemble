import { useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import type { RecruitmentInviteList, RecruitmentInvitationState } from '../../modules/events/invitations.server.js'
import { inviteRecruitmentMember, searchGuildInvitees, sendGuildInvite } from '../../server/events.functions'
import { Icon } from '../ui/icon'
import { Button } from '../ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '../ui/dialog'

function GuildInviteSearch({ eventId, pending, setPending }: { eventId: string; pending: boolean; setPending: (value: boolean) => void }) {
  const router = useRouter()
  const [sent, setSent] = useState(false)
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<readonly { subject: string; displayName: string }[]>([])
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  const command = useRef<string | undefined>(undefined)

  async function search() {
    setSent(false); setPending(true); setLink(''); setPeople([]); setSubject(''); setMessage('')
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
      setSent(true)
      void router.invalidate().catch(() => {})
    } catch { setMessage('초대를 처리하지 못했습니다. 다시 시도하십시오.') }
    finally { setPending(false) }
  }

  return <section aria-label="Discord 서버 멤버 초대" className="stack-small">
    <form className="stack-small" onSubmit={e => { e.preventDefault(); if (!pending && query.trim()) void search() }}>
      <label className="field"><span className="field-label">서버 멤버 이름 또는 Discord ID</span>
        <input className="field-input" value={query} maxLength={100} disabled={pending} onChange={e => {
          setQuery(e.target.value); setPeople([]); setSubject(''); setLink(''); setMessage('')
        }} /></label>
      <Button type="submit" disabled={pending || !query.trim()} variant="secondary">서버 멤버 검색</Button>
    </form>
    {people.length > 0 ? <><label className="field"><span className="field-label">초대할 서버 멤버</span>
      <select className="field-input" disabled={pending} value={subject} onChange={e => {
        setSubject(e.target.value); setSent(false); setLink(''); setMessage(''); command.current = undefined
      }}>{people.map(p => <option key={p.subject} value={p.subject}>{p.displayName} · {p.subject}</option>)}</select></label>
      </> : null}
    {message ? <p role="status">{message}</p> : null}
    {link ? <><input className="field-input" aria-label="친구에게 보낼 초대 링크" readOnly value={link} onFocus={e => e.target.select()} />
      <Button variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); setMessage('초대 링크를 복사했습니다.') } catch { setMessage('위 링크를 선택해 복사하십시오.') } }}>초대 링크 복사</Button></> : null}
    <InviteActions disabled={pending || !subject || sent} onInvite={() => void invite()} />
  </section>
}

function InviteActions({ disabled, onInvite }: { disabled: boolean; onInvite: () => void }) {
  return <div className="dialog-actions">
    <DialogClose className="button button-secondary"><Icon name="chevron-left" size={16} />돌아가기</DialogClose>
    <Button disabled={disabled} onClick={onInvite}><Icon name="invite" size={18} />초대하기</Button>
  </div>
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
  const [directory, setDirectory] = useState(false)
  const usingDirectory = directory || !invites.candidates.length
  const [targetMemberId, setTargetMemberId] = useState(invites.candidates[0]?.memberId ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const command = useRef<{ readonly id: string; readonly targetMemberId: string } | undefined>(undefined)
  const target = invites.candidates.find((candidate) => candidate.memberId === targetMemberId) ?? invites.candidates[0]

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
    <h2 className="section-title">친구 초대</h2>
    {openForInvites ? <Dialog onOpenChange={close} open={open}>
      <Button disabled={disabled || pending} onClick={() => { setDirectory(false); setOpen(true) }} variant="secondary"><Icon name="invite" size={18} />친구 초대하기</Button>
      {open ? <DialogContent described={false}>
        <DialogTitle className="section-title">친구 초대하기</DialogTitle>
        {invites.candidates.length > 0 ? <div className="invite-sources" role="group" aria-label="찾는 방법">
          <button type="button" aria-pressed={!usingDirectory} disabled={pending} onClick={() => setDirectory(false)}>친구 목록</button>
          <button type="button" aria-pressed={usingDirectory} disabled={pending} onClick={() => setDirectory(true)}>서버에서 찾기</button>
        </div> : null}
        {usingDirectory ? <GuildInviteSearch eventId={eventId} pending={pending} setPending={setPending} /> : <>
        <label className="field" htmlFor="recruitment-invite-target">
          <span className="field-label" id="invite-target-label">초대할 친구</span>
          <select className="field-input" disabled={pending} id="recruitment-invite-target" aria-labelledby="invite-target-label" onChange={(event) => selectTarget(event.target.value)} value={target?.memberId ?? ''}>
            {invites.candidates.map((candidate) => <option key={candidate.memberId} value={candidate.memberId}>{candidate.displayName}</option>)}
          </select>
        </label>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
        <InviteActions disabled={pending || !target} onInvite={() => void submit()} />
        </>}
      </DialogContent> : null}
    </Dialog> : null}
    {invites.invitations.length > 0 ? <div className="stack-small">
      <h3 className="field-label">보낸 초대</h3>
      <ul className="participant-list">
        {invites.invitations.map((invitation) => <li key={invitation.memberId}><span>{invitation.displayName}</span><span className="support-text">{stateLabel(invitation.state)}</span></li>)}
      </ul>
    </div> : null}
  </section>
}
