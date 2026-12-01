import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Card } from '../ui/card'
import type { EventPublication, PublicationDisplayState } from '../../modules/discord-events/types.js'

type PublicationPresentation = {
  readonly action: string | null
  readonly description: string
  readonly label: string
  readonly tone: 'error' | 'neutral' | 'success' | 'warning'
}

function presentation(state: PublicationDisplayState): PublicationPresentation {
  switch (state) {
    case 'published': return { label: 'Discord 이벤트 게시됨', tone: 'success', description: 'Discord 서버의 예약 이벤트에서 시간을 확인할 수 있습니다.', action: null }
    case 'pending': return { label: '게시 준비 중', tone: 'warning', description: 'Discord에 예약 이벤트를 만드는 중입니다. 약속 자체는 이미 확정되었습니다.', action: '상태 새로고침' }
    case 'cleaning_up': return { label: '이전 이벤트 정리 중', tone: 'warning', description: '변경되거나 취소된 이전 예약 이벤트를 정리하고 있습니다.', action: '상태 새로고침' }
    case 'failed': return { label: '게시 확인 필요', tone: 'error', description: 'Discord 이벤트를 게시하지 못했습니다. 웹의 확정 약속은 그대로 유지됩니다.', action: '상태 새로고침' }
    case 'needs_attention': return { label: '관리자 확인 필요', tone: 'error', description: 'Discord의 이전 이벤트 결과를 자동으로 확정할 수 없습니다. 관리자에게 알려 주십시오.', action: '상태 새로고침' }
    case 'missing': return { label: 'Discord 이벤트를 찾지 못함', tone: 'error', description: '게시했던 이벤트가 삭제되었거나 현재 확인할 수 없습니다. 약속 시간은 바뀌지 않습니다.', action: '상태 새로고침' }
    case 'mismatch': return { label: 'Discord 이벤트 정보가 다름', tone: 'warning', description: 'Discord 이벤트의 시간이나 링크가 약속과 다릅니다. 약속 시간은 웹의 확정 일정이 기준입니다.', action: '상태 새로고침' }
    case 'ended': return { label: 'Discord 이벤트 종료됨', tone: 'neutral', description: '이 예약 이벤트는 이미 시작했거나 종료되었습니다.', action: null }
    case 'disabled': return { label: 'Discord 이벤트 게시 꺼짐', tone: 'neutral', description: '관리자가 서버 게시를 켜면 이후 확정되는 약속부터 Discord 이벤트로 게시할 수 있습니다.', action: null }
    case 'not_configured': return { label: 'Discord 이벤트 미설정', tone: 'neutral', description: '이 서버는 아직 Discord 예약 이벤트 게시를 설정하지 않았습니다.', action: null }
    case 'not_published': return { label: 'Discord 이벤트 없음', tone: 'neutral', description: '이 약속은 Discord 예약 이벤트로 게시되지 않았습니다.', action: null }
  }
}

export function DiscordEventPublication({
  publication,
  onRefresh,
  pending = false,
}: {
  readonly publication: EventPublication
  readonly onRefresh?: () => void
  readonly pending?: boolean
}) {
  const current = presentation(publication.state)
  return <Card aria-labelledby="discord-event-publication-title" className="discord-event-publication stack-small">
    <div className="settings-title-row">
      <h2 className="section-title" id="discord-event-publication-title">Discord 예약 이벤트</h2>
      <Badge tone={current.tone}>{current.label}</Badge>
    </div>
    <p className="support-text">{current.description}</p>
    {publication.discordEventUrl && publication.state === 'published' ? <a className="button button-secondary" href={publication.discordEventUrl} rel="noreferrer" target="_blank">Discord 이벤트 열기</a> : null}
    {current.action && onRefresh ? <Button disabled={pending} onClick={onRefresh} variant="secondary">{pending ? '확인 중' : current.action}</Button> : null}
  </Card>
}
