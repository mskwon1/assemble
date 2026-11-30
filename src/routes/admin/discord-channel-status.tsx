import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { ConfirmAction } from '../../components/parties/party-ui'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardHeader } from '../../components/ui/card'
import { getChannelStatusSettings, requestChannelStatusAction, setChannelStatusEnabled } from '../../server/discord-channel-status.functions'
import { getViewer } from '../../server/identity.functions'
import type { ChannelStatusAction, ChannelStatusBinding, ChannelStatusSettings } from '../../modules/discord-channel-status/service.server.js'

type AdminData = { readonly settings: ChannelStatusSettings; readonly viewer: Viewer }

export const Route = createFileRoute('/admin/discord-channel-status')({
  loader: {
    staleReloadMode: 'blocking',
    handler: async (): Promise<AdminData> => {
      const viewer = await getViewer()
      if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/admin/discord-channel-status' } })
      if (viewer.role !== 'admin') throw redirect({ to: '/' })
      const result = await getChannelStatusSettings()
      if (!result.ok) throw new Error(result.message)
      return { settings: result.value, viewer }
    },
  },
  component: DiscordChannelStatusAdmin,
})

function DiscordChannelStatusAdmin() {
  const initial = Route.useLoaderData()
  const [settings, setSettings] = useState(initial.settings)
  const [exposureAcknowledged, setExposureAcknowledged] = useState(false)
  const [error, setError] = useState<string>()
  const [message, setMessage] = useState<string>()
  const [hydrated, setHydrated] = useState(false)
  const [pending, setPending] = useState(false)
  const [pendingBindingId, setPendingBindingId] = useState<string>()
  const [recreateAcknowledged, setRecreateAcknowledged] = useState<string>()

  useEffect(() => setHydrated(true), [])
  const configured = Boolean(settings.configuration.guildId && settings.configuration.channelId && settings.configuration.publicOrigin)
  const busy = !hydrated || pending || Boolean(pendingBindingId)

  async function refresh(): Promise<boolean> {
    setError(undefined)
    try {
      const result = await getChannelStatusSettings()
      if (!result.ok) { setError(result.message); return false }
      setSettings(result.value)
      return true
    } catch {
      setError('Discord 채널 현황을 불러오지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.')
      return false
    }
  }

  async function update(enabled: boolean) {
    setError(undefined)
    setMessage(undefined)
    setPending(true)
    try {
      const result = await setChannelStatusEnabled({ data: { expectedRevision: settings.revision, enabled, exposureAcknowledged: enabled ? exposureAcknowledged : false } })
      if (!result.ok) { setError(result.message); return }
      setSettings(result.value)
      setExposureAcknowledged(false)
      setMessage(enabled ? '채널 응답 현황을 켰습니다. 지금부터 새로 시간 조율을 시작한 모집부터 메시지를 올립니다.' : '새 채널 응답 현황 게시를 중지했습니다. 기존 상태 메시지의 신원과 입력 버튼도 정리합니다.')
    } catch {
      setError('Discord 채널 현황 설정을 저장하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.')
    } finally {
      setPending(false)
    }
  }

  async function requestAction(binding: ChannelStatusBinding, action: ChannelStatusAction, duplicateRiskAcknowledged = false) {
    setError(undefined)
    setMessage(undefined)
    setPendingBindingId(binding.id)
    try {
      const result = await requestChannelStatusAction({ data: { action, bindingId: binding.id, expectedRevision: settings.revision, ...(duplicateRiskAcknowledged ? { duplicateRiskAcknowledged: true } : {}) } })
      if (!result.ok) { setError(result.message); return }
      setMessage(action === 'recreate' ? '새 상태 메시지 게시를 요청했습니다. 잠시 뒤 최신 상태를 확인하십시오.' : '상태 메시지 갱신을 다시 요청했습니다. 잠시 뒤 최신 상태를 확인하십시오.')
      await refresh()
    } catch {
      setError('Discord 채널 현황 작업을 요청하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.')
    } finally {
      setPendingBindingId(undefined)
    }
  }

  return <AppShell viewer={initial.viewer}>
    <main className="page stack">
      <header className="stack-small"><p className="eyebrow">관리자 전용</p><h1 className="page-title">Discord 채널 응답 현황</h1><p className="support-text">시간 조율 중인 모집의 제출 완료·미응답을 친구 채널에서 함께 확인합니다.</p></header>
      <Card aria-labelledby="channel-status-settings-title" className="stack-small">
        <CardHeader><div className="settings-title-row"><h2 className="section-title" id="channel-status-settings-title">게시 설정</h2><Badge tone={settings.enabled ? 'success' : 'neutral'}>{settings.enabled ? '게시 켜짐' : '게시 꺼짐'}</Badge></div><p className="support-text">기존 Discord 명령 채널에 모집별 메시지 하나를 게시하고, 응답이 바뀌면 같은 메시지를 갱신합니다.</p></CardHeader>
        <dl className="proposal-summary"><div><dt>Discord 서버</dt><dd>{settings.configuration.guildId ?? '아직 설정하지 않음'}</dd></div><div><dt>게시 채널</dt><dd>{settings.configuration.channelId ?? '아직 설정하지 않음'}</dd></div><div><dt>웹 공개 주소</dt><dd>{settings.configuration.publicOrigin ?? '아직 설정하지 않음'}</dd></div></dl>
        {!settings.enabled ? <label className="field discord-exposure-check"><span><input checked={exposureAcknowledged} disabled={busy} onChange={(event) => setExposureAcknowledged(event.target.checked)} type="checkbox" /> 채널 독자가 참가자의 Discord 태그와 응답 여부를 볼 수 있음을 확인했습니다.</span><span className="field-help">가능한 날짜·시간은 표시하지 않습니다. 최초 요청 때만 참가자를 호출하고 이후 갱신은 조용히 처리합니다. 기존 개인 DM도 그대로 보냅니다.</span></label> : <p className="support-text">게시를 끄면 새 메시지를 만들지 않고, 기존 상태판의 참가자 태그와 시간 입력 버튼을 제거합니다.</p>}
        {!configured && !settings.enabled ? <p className="field-error" role="alert">서버 환경에 Discord 서버 ID, 명령 채널 ID, localhost가 아닌 HTTPS 공개 주소를 먼저 설정하십시오.</p> : null}
        {error ? <p aria-live="polite" className="field-error" role="alert">{error}</p> : null}
        {message ? <p aria-live="polite" className="support-text">{message}</p> : null}
        <div className="settings-actions">{!settings.enabled ? <Button disabled={busy || !configured || !exposureAcknowledged} onClick={() => void update(true)}>{pending ? '저장 중' : '게시 켜기'}</Button> : <ConfirmAction action={() => update(false)} description="새 응답 현황을 채널에 올리지 않고, 기존 메시지에서는 참가자 태그와 입력 버튼을 지웁니다. 웹과 개인 DM은 그대로 쓸 수 있습니다." disabled={busy} title="Discord 채널 현황 게시 끄기"><span>{pending ? '중지 중' : '게시 끄기'}</span></ConfirmAction>}</div>
      </Card>
      <section aria-labelledby="channel-status-binding-list" className="stack-small"><div className="settings-title-row"><h2 className="section-title" id="channel-status-binding-list">상태 메시지·복구</h2><Button compact disabled={busy} onClick={() => void refresh()} variant="ghost">최신 상태 확인</Button></div>{settings.bindings.length === 0 ? <Card className="state-panel"><p>아직 채널 상태 메시지가 없습니다. 게시를 켠 뒤 새로 시간 조율을 시작한 모집부터 대상이 됩니다.</p></Card> : <div className="invitation-list">{settings.bindings.map((binding) => <ChannelStatusBindingCard binding={binding} busy={busy} key={binding.id} onRequest={requestAction} recreateAcknowledged={recreateAcknowledged === binding.id} setRecreateAcknowledged={(checked) => setRecreateAcknowledged(checked ? binding.id : undefined)} />)}</div>}</section>
      <Link className="button button-ghost button-compact" to="/admin/discord-events">Discord 예약 이벤트 관리</Link>
    </main>
  </AppShell>
}

function bindingStatus(binding: ChannelStatusBinding): { readonly label: string; readonly tone: 'error' | 'neutral' | 'success' | 'warning' } {
  if (binding.syncState === 'needs_attention') return { label: '관리자 확인 필요', tone: 'error' }
  if (binding.syncState === 'retry') return { label: '다시 시도 대기', tone: 'warning' }
  if (binding.syncState === 'disabled') return { label: '공유 중지됨', tone: 'neutral' }
  if (binding.messageId && binding.syncState === 'succeeded') return { label: '게시됨', tone: 'success' }
  return { label: '처리 대기', tone: 'warning' }
}

function bindingReason(binding: ChannelStatusBinding): string {
  if (binding.errorCode === 'create_outcome_unknown') return '이전 게시 요청 결과를 안전하게 확인하지 못했습니다. 중복 위험을 확인한 뒤에만 새 메시지를 만들 수 있습니다.'
  if (binding.errorCode === 'not-found' || binding.errorCode === 'remote_deleted') return 'Discord에서 상태 메시지 또는 게시 채널을 찾지 못했습니다. 중복 위험을 확인한 뒤 새 메시지를 만들 수 있습니다.'
  if (binding.errorCode === 'forbidden') return '봇의 채널 보기 또는 메시지 전송 권한을 확인하십시오.'
  if (binding.errorCode === 'unauthorized') return '봇 토큰을 수정한 뒤 알림 공급자 차단을 해제하고 다시 시도하십시오.'
  if (binding.errorCode === 'channel_scope_invalid') return '설정한 채널이 이 Discord 서버의 일반 텍스트 채널인지 확인하십시오.'
  if (binding.errorCode === 'invalid_discord_identity') return '참가자의 Discord 계정 식별자를 확인하십시오.'
  if (binding.errorCode === 'invalid_public_origin') return '웹 공개 주소가 localhost가 아닌 HTTPS 주소인지 확인하십시오.'
  if (binding.errorCode === 'message_too_long') return '상태 메시지가 Discord 길이 제한을 넘었습니다. 게임 이름과 참가자 수를 확인하십시오.'
  if (binding.errorCode === 'retry_limit' || binding.errorCode === 'retries_exhausted') return 'Discord 요청 재시도 한도를 넘었습니다. 채널 권한과 연결 상태를 확인하십시오.'
  if (binding.errorCode === 'participant_limit_exceeded') return '참가자가 상태판의 안전한 표시 한도를 넘었습니다. 웹과 개인 DM은 계속 사용할 수 있습니다.'
  if (binding.syncState === 'disabled') return '채널 응답 현황 공유를 중지해 참가자 태그와 입력 버튼을 제거했습니다.'
  if (binding.syncState === 'needs_attention') return 'Discord 게시 또는 갱신을 완료하지 못했습니다. 설정과 봇 권한을 확인하십시오.'
  if (binding.messageId && binding.syncState === 'succeeded') return 'Discord 상태 메시지가 현재 모집의 응답 현황을 따라가고 있습니다.'
  return 'Discord 상태 메시지를 준비하거나 다시 시도하고 있습니다.'
}

function ChannelStatusBindingCard({ binding, busy, onRequest, recreateAcknowledged, setRecreateAcknowledged }: { readonly binding: ChannelStatusBinding; readonly busy: boolean; readonly onRequest: (binding: ChannelStatusBinding, action: ChannelStatusAction, duplicateRiskAcknowledged?: boolean) => Promise<void>; readonly recreateAcknowledged: boolean; readonly setRecreateAcknowledged: (checked: boolean) => void }) {
  const status = bindingStatus(binding)
  const can = (action: ChannelStatusAction) => binding.allowedActions.includes(action)
  const link = binding.messageId ? `https://discord.com/channels/${encodeURIComponent(binding.guildId)}/${encodeURIComponent(binding.channelId)}/${encodeURIComponent(binding.messageId)}` : undefined
  return <Card className="stack-small"><div className="settings-title-row"><h3 className="section-title">{binding.gameName ?? '게임 약속'}</h3><Badge tone={status.tone}>{status.label}</Badge></div><p className="support-text">{bindingReason(binding)}</p><div className="settings-actions">{link ? <a className="button button-secondary button-compact" href={link} rel="noreferrer" target="_blank">Discord 메시지 열기</a> : null}{can('retry') ? <Button compact disabled={busy} onClick={() => void onRequest(binding, 'retry')} variant="secondary">다시 시도</Button> : null}</div>{can('recreate') ? <div className="stack-small"><label className="field discord-exposure-check"><span><input checked={recreateAcknowledged} disabled={busy} onChange={(event) => setRecreateAcknowledged(event.target.checked)} type="checkbox" /> 이전 요청 결과가 늦게 도착하면 상태 메시지가 중복될 수 있음을 확인했습니다.</span></label><Button disabled={busy || !recreateAcknowledged} onClick={() => void onRequest(binding, 'recreate', true)} variant="secondary">새 상태 메시지 게시</Button></div> : null}</Card>
}
