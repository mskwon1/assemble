import { useRef, useState } from 'react'
import { useHydrated } from '@tanstack/react-router'
import { getRecruitmentEvent } from '../../server/events.functions'
import { Avatar } from '../ui/avatar'
import { Button } from '../ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '../ui/dialog'
import { Icon } from '../ui/icon'

export type RosterMember = { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }
type Participant = { readonly id: string; readonly member: RosterMember; readonly isHost: boolean }

export function ParticipantStack({ participants, detail = false }: { participants: readonly Participant[]; detail?: boolean }) {
  return <ul aria-label="참가자 명단" className={`participant-list ${detail ? 'detail-roster' : 'roster-grid'}`} tabIndex={detail ? 0 : undefined}>{participants.map(({ id, member, isHost }) =>
    <li key={id}><Avatar name={member.displayName} src={member.profileImageUrl ?? undefined} />
      <span>{member.displayName}{isHost && !detail ? ' · 방장' : ''}</span>
      {detail && isHost ? <span aria-label="방장" className="roster-crown" role="img" title="방장"><Icon name="crown" size={16} /></span> : null}
    </li>)}</ul>
}

export function RosterPreview({ eventId, count, preview }: { eventId: string; count: number; preview: readonly RosterMember[] }) {
  const hydrated = useHydrated()
  const [open, setOpen] = useState(false)
  const [people, setPeople] = useState<readonly Participant[]>()
  const [error, setError] = useState('')
  const request = useRef(0)
  async function load() {
    const version = ++request.current
    setPeople(undefined)
    setError('')
    try {
      const result = await getRecruitmentEvent({ data: { eventId } })
      if (version !== request.current) return
      if (result.ok && result.value) setPeople(result.value.participants)
      else setError(result.ok ? '모집을 찾을 수 없습니다.' : result.message)
    } catch {
      if (version === request.current) setError('참가자 명단을 불러오지 못했습니다.')
    }
  }
  function changeOpen(next: boolean) {
    setOpen(next)
    if (next) void load()
    else request.current++
  }
  return <Dialog open={open} onOpenChange={changeOpen}>
    <button type="button" disabled={!hydrated} className="roster-trigger" aria-label={`참가자 ${count}명 전체 보기`} onClick={() => changeOpen(true)}>
      {preview.length ? <span className="avatar-pile" aria-hidden="true">{preview.map(member =>
        <Avatar key={member.id} name={member.displayName} src={member.profileImageUrl ?? undefined} />)}</span> : <Icon name="people" size={17} />}
      {count > preview.length + 1 ? <span>+{count - preview.length - 1}</span> : null}
    </button>
    {open ? <DialogContent described={false}>
      <DialogTitle className="section-title">전체 참가자</DialogTitle>
      {people ? <ParticipantStack participants={people} /> : error
        ? <><p role="alert" className="field-error">{error}</p><Button onClick={() => void load()} variant="secondary">다시 시도</Button></>
        : <p role="status">명단을 불러오는 중입니다.</p>}
      <div className="dialog-actions"><DialogClose className="button button-secondary">닫기</DialogClose></div>
    </DialogContent> : null}
  </Dialog>
}
