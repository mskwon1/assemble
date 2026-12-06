import { useEffect, useRef, useState } from 'react'
import type { RecruitmentInviteList } from '../../modules/events/invitations.server.js'
import { inviteRecruitmentMember, searchGuildInvitees, sendGuildInvite } from '../../server/events.functions'
import { Avatar } from '../ui/avatar'
import { Button } from '../ui/button'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import { Icon } from '../ui/icon'

type Person = { readonly subject: string; readonly displayName: string; readonly username?: string; readonly memberId?: string; readonly profileImageUrl?: string | null }
type Recipient = Person & { readonly commandId: string; readonly selectedLabel?: string }
type Outcome = { kind: 'dm' } | { kind: 'link'; url: string } | { kind: 'error'; message: string }

function personLabel(person: Person, people: readonly Person[]): string {
  const sameName = people.filter(other => other.displayName === person.displayName)
  if (sameName.length < 2) return person.displayName
  const qualifier = person.username ? '@' + person.username : String(sameName.findIndex(other => other.subject === person.subject) + 1)
  return person.displayName + ' (' + qualifier + ')'
}

function People({ people, selected, onToggle }: {
  people: readonly Person[]; selected: readonly Recipient[]; onToggle: (person: Person, label: string) => void
}) {
  const checked = new Set(selected.map(person => person.subject))
  return <div className="invite-people">
    {people.map(person => <label className="invite-person" key={person.subject}>
      <input type="checkbox" checked={checked.has(person.subject)} onChange={() => onToggle(person, personLabel(person, people))} />
      <span aria-hidden="true" className="invite-avatar"><Avatar name={person.displayName} src={person.profileImageUrl ?? undefined} /></span>
      <span>{personLabel(person, people)}</span>
    </label>)}
  </div>
}

function GuildSearch({ eventId, selected, onToggle }: {
  eventId: string; selected: readonly Recipient[]; onToggle: (person: Person, label: string) => void
}) {
  const [query, setQuery] = useState('')
  const [composing, setComposing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ people?: readonly Person[]; error?: string }>({})
  const term = query.trim()
  useEffect(() => {
    if (composing) return
    let active = true
    async function search() {
      try {
        const response = await searchGuildInvitees({ data: { eventId, query: term } })
        if (active) setResult(response.ok ? { people: response.value } : { error: response.message })
      } catch {
        if (active) setResult({ error: '서버 멤버를 불러오지 못했습니다.' })
      }
    }
    const timer = window.setTimeout(() => { void search() }, term ? 300 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [eventId, term, composing, attempt])

  return <section aria-label="Discord 서버 멤버 초대" className="stack-small">
    <label className="field"><span className="field-label">서버 멤버 이름 또는 Discord ID</span>
      <input className="field-input" type="search" value={query} maxLength={100}
        onCompositionStart={() => { setComposing(true); setResult({}) }}
        onCompositionEnd={() => setComposing(false)}
        onChange={event => {
          const value = event.target.value
          if (value.trim() !== term) setResult({})
          setQuery(value)
        }} /></label>
    {result.people?.length ? <People people={result.people} selected={selected} onToggle={onToggle} />
      : <p className="support-text" role="status">{result.error ?? (result.people
        ? term ? '해당 이름으로 초대할 수 있는 서버 멤버가 없습니다.' : '초대할 수 있는 서버 멤버가 없습니다.'
        : composing ? '검색어를 입력하고 있습니다.' : '서버 멤버를 불러오는 중입니다.')}</p>}
    {result.error && <Button variant="secondary" onClick={() => { setResult({}); setAttempt(value => value + 1) }}>다시 시도</Button>}
  </section>
}

function InviteLink({ name, url }: { name: string; url: string }) {
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setFeedback('링크를 복사했습니다.')
    } catch { setFeedback('위 링크를 선택해 복사하십시오.') }
  }
  return <div className="invite-link">
    <input className="field-input" aria-label={`${name}에게 보낼 초대 링크`} value={url} readOnly onFocus={e => e.target.select()} />
    <Button className="button-compact" aria-label={`${name} 초대 링크 복사`} variant="secondary" onClick={() => void copy()}><Icon name="link" size={16} />복사</Button>
    {feedback && <span role="status" className="support-text">{feedback}</span>}
  </div>
}

export function RecruitmentInviteDialog({ eventId, candidates, onClose }: {
  eventId: string; candidates: RecruitmentInviteList['candidates']; onClose: (refresh: boolean) => void
}) {
  const [directory, setDirectory] = useState(false)
  const [selected, setSelected] = useState<Recipient[]>([])
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, Outcome>>(new Map())
  const [submitted, setSubmitted] = useState(false)
  const [sending, setSending] = useState(false)
  const locked = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const usingDirectory = directory || !candidates.length
  const failed = selected.filter(person => outcomes.get(person.subject)?.kind === 'error')
  function recipientName(person: Recipient) {
    return person.selectedLabel ?? personLabel(person, selected)
  }
  function toggle(person: Person, label?: string) {
    if (locked.current) return
    const entry = { ...person, commandId: crypto.randomUUID(), selectedLabel: label !== person.displayName ? label : undefined }
    setSelected(current => current.some(p => p.subject === person.subject)
      ? current.filter(p => p.subject !== person.subject) : [...current, entry])
  }

  async function submit(recipients: readonly Recipient[]) {
    if (locked.current || !recipients.length) return
    locked.current = true
    setSending(true)
    setSubmitted(true)
    setOutcomes(current => {
      const next = new Map(current)
      for (const person of recipients) next.delete(person.subject)
      return next
    })
    try {
      for (const person of recipients) {
        if (!mounted.current) break
        let outcome: Outcome
        try {
          const data = { eventId, commandId: person.commandId }
          if (person.memberId) {
            const response = await inviteRecruitmentMember({ data: { ...data, targetMemberId: person.memberId } })
            outcome = response.ok ? { kind: 'dm' } : { kind: 'error', message: response.message }
          } else {
            const response = await sendGuildInvite({ data: { ...data, subject: person.subject } })
            outcome = response.ok ? response.value : { kind: 'error', message: response.message }
          }
        } catch { outcome = { kind: 'error', message: '연결을 확인한 뒤 다시 시도하십시오.' } }
        if (mounted.current) setOutcomes(current => new Map(current).set(person.subject, outcome))
      }
    } finally {
      locked.current = false
      if (mounted.current) setSending(false)
    }
  }

  function close() {
    if (!locked.current) onClose(submitted)
  }

  return <Dialog open onOpenChange={next => { if (!next) close() }}>
    <DialogContent described={false}>
      <DialogTitle className="section-title">{submitted ? '초대 결과' : '친구 초대하기'}</DialogTitle>
      {submitted ? <>
        <p className="support-text" role="status">{sending ? `${outcomes.size}/${selected.length}명 처리 중` : `${selected.length - failed.length}명 초대 처리 · 실패 ${failed.length}명`}</p>
        <ul className="invite-results">{selected.map(person => {
          const result = outcomes.get(person.subject)
          const name = recipientName(person)
          return <li key={person.subject}>
            <strong>{name}</strong>
            {result?.kind === 'link' ? <><span className="support-text">직접 보낼 링크</span><InviteLink name={name} url={result.url} /></>
              : <span className={result?.kind === 'error' ? 'field-error' : 'support-text'}>{result?.kind === 'dm' ? 'DM 발송 요청' : result?.kind === 'error' ? result.message : '처리 대기'}</span>}
          </li>
        })}</ul>
      </> : <>
        {candidates.length > 0 && <div className="invite-sources" role="group" aria-label="찾는 방법">
          <button type="button" aria-pressed={!usingDirectory} onClick={() => setDirectory(false)}>친구 목록</button>
          <button type="button" aria-pressed={usingDirectory} onClick={() => setDirectory(true)}>서버에서 찾기</button>
        </div>}
        {usingDirectory ? <GuildSearch eventId={eventId} selected={selected} onToggle={toggle} />
          : <fieldset className="invite-options"><legend className="field-label">초대할 친구</legend><People people={candidates} selected={selected} onToggle={toggle} /></fieldset>}
        {selected.length > 0 && <div className="invite-selection" role="group" aria-label="선택한 사람">{selected.map(person =>
          <button type="button" key={person.subject} aria-label={`${recipientName(person)} 선택 해제`} onClick={() => toggle(person)}>{recipientName(person)} <span aria-hidden="true">×</span></button>,
        )}</div>}
      </>}
      <div className="dialog-actions">
        <Button disabled={sending} variant="secondary" onClick={close}><Icon name="chevron-left" size={16} />{submitted ? '닫기' : '돌아가기'}</Button>
        {!submitted && <Button disabled={!selected.length} onClick={() => void submit(selected)}><Icon name="invite" size={18} />{selected.length ? `${selected.length}명 초대하기` : '초대하기'}</Button>}
        {submitted && failed.length > 0 && !sending && <Button onClick={() => void submit(failed)}>실패한 {failed.length}명 다시 시도</Button>}
      </div>
    </DialogContent>
  </Dialog>
}
