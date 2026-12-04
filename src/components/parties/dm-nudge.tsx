import { useEffect, useState } from 'react'
import { answerDiscordNudge, getDiscordNudgePending } from '../../server/discord.functions'
import { Button } from '../ui/button'
import { Card } from '../ui/card'

// Carries a successful create across a client navigation; ordinary visits and reloads have no offer.
let createdOffer: { memberId: string; eventId: string } | undefined
export function rememberCreatedOffer(memberId: string, eventId: string) { createdOffer = { memberId, eventId } }
export function takeCreatedOffer(memberId: string, eventId: string): boolean {
  const offer = createdOffer
  createdOffer = undefined
  return offer?.memberId === memberId && offer.eventId === eventId
}

export function DmNudge({ memberId, created }: { memberId: string; created: boolean }) {
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [lookupFailed, setLookupFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    void getDiscordNudgePending({ data: memberId })
      .then(value => { if (active) setVisible(value) })
      .catch(() => { if (active) setLookupFailed(true) })
    return () => { active = false }
  }, [memberId, attempt])
  async function answer(consented: boolean) {
    setPending(true)
    try {
      const state = await answerDiscordNudge({ data: { memberId, consented } })
      setVisible(false)
      setMessage(state.consentedAt ? '이 서버의 DM 알림을 켰습니다.' : 'DM 알림은 내 약속이나 설정에서 켤 수 있습니다.')
    } catch { setMessage('선택을 저장하지 못했습니다. 다시 시도하십시오.') }
    finally { setPending(false) }
  }
  if (lookupFailed) return <div className="settings-actions"><span className="support-text" role="status">DM 알림 설정을 불러오지 못했습니다.</span>
    <Button variant="ghost" onClick={() => { setLookupFailed(false); setAttempt(previous => previous + 1) }}>다시 확인</Button></div>
  if (!visible) return message ? <p role="status" className="support-text">{message}</p> : null
  return <Card className="stack-small" aria-label="Discord 알림 선택">
    <strong>{created ? '모집을 만들었습니다.' : '모집에 참가했습니다.'}</strong>
    <p className="support-text">이 서버의 모집 초대와 일정 알림을 DM으로 받으시겠습니까?</p>
    <div className="settings-actions"><Button disabled={pending} onClick={() => answer(true)}>이 서버의 DM 알림 켜기</Button>
      <Button variant="ghost" disabled={pending} onClick={() => answer(false)}>나중에</Button></div>
    {message ? <p role="alert" className="field-error">{message}</p> : null}
  </Card>
}
