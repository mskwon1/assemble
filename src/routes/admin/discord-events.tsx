import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useState, type MouseEvent } from 'react'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { ConfirmAction } from '../../components/parties/party-ui'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardHeader } from '../../components/ui/card'
import { getPublicationSettings, requestPublicationAction, setPublicationEnabled } from '../../server/discord-events.functions'
import { getViewer } from '../../server/identity.functions'
import type { DiscordEventAction, PublicationBinding, PublicationSettings } from '../../modules/discord-events/types.js'

type AdminData = { readonly settings: PublicationSettings; readonly viewer: Viewer }

export const Route = createFileRoute('/admin/discord-events')({
  loader: {
    staleReloadMode: 'blocking',
    handler: async (): Promise<AdminData> => {
      const viewer = await getViewer()
      if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/admin/discord-events' } })
      if (viewer.role !== 'admin') throw redirect({ to: '/' })
      const result = await getPublicationSettings()
      if (!result.ok) throw new Error(result.message)
      return { settings: result.value, viewer }
    },
  },
  component: DiscordEventAdmin,
})

function DiscordEventAdmin() {
  const initial = Route.useLoaderData()
  const [settings, setSettings] = useState(initial.settings)
  const [exposureAcknowledged, setExposureAcknowledged] = useState(false)
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const [hydrated, setHydrated] = useState(false)
  const [pending, setPending] = useState(false)
  const [pendingBindingId, setPendingBindingId] = useState<string>()
  const [duplicateRiskBindingId, setDuplicateRiskBindingId] = useState<string>()
  const [adoption, setAdoption] = useState<{ readonly bindingId: string; readonly remoteEventUrl: string; readonly ownershipAcknowledged: boolean }>()

  useEffect(() => setHydrated(true), [])

  async function update(enabled: boolean) {
    setError(undefined)
    setMessage(undefined)
    setPending(true)
    try {
      const result = await setPublicationEnabled({ data: { expectedRevision: settings.revision, enabled, exposureAcknowledged: enabled ? exposureAcknowledged : false } })
      if (!result.ok) { setError(result.message); return }
      setSettings(result.value)
      setExposureAcknowledged(false)
      setMessage(enabled ? 'Discord 예약 이벤트 게시를 켰습니다. 지금부터 새로 확정하는 약속만 게시 대상이 됩니다.' : '새 Discord 예약 이벤트 게시를 중지했습니다. 기존 이벤트는 정리 작업을 진행합니다.')
    } catch {
      setError('Discord 예약 이벤트 설정을 저장하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.')
    } finally {
      setPending(false)
    }
  }

  const enabled = settings.enabled
  const configured = Boolean(settings.configuration.guildId && settings.configuration.publicOrigin)
  const busy = !hydrated || pending || Boolean(pendingBindingId)

  async function refresh(): Promise<boolean> {
    setError(undefined)
    try {
      const result = await getPublicationSettings()
      if (!result.ok) { setError(result.message); return false }
      setSettings(result.value)
      return true
    } catch {
      setError('Discord 예약 이벤트 상태를 불러오지 못했습니다. 다시 시도하십시오.')
      return false
    }
  }

  async function requestAction(binding: PublicationBinding, action: DiscordEventAction, options: { readonly duplicateRiskAcknowledged?: boolean; readonly remoteEventUrl?: string; readonly remoteOwnershipAcknowledged?: boolean } = {}): Promise<boolean> {
    setError(undefined)
    setMessage(undefined)
    setPendingBindingId(binding.id)
    try {
      const result = await requestPublicationAction({ data: { action, bindingId: binding.id, expectedRevision: binding.desiredRevision, ...options } })
      if (!result.ok) { setError(result.message); return false }
      setMessage('Discord 이벤트 요청을 보냈습니다. 연결 상태가 갱신되면 결과를 확인할 수 있습니다.')
      await refresh()
      return true
    } catch {
      setError('Discord 이벤트 작업을 요청하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.')
      return false
    } finally {
      setPendingBindingId(undefined)
    }
  }

  return <AppShell viewer={initial.viewer}>
    <main className="page stack">
      <header className="stack-small"><p className="eyebrow">관리자 전용</p><h1 className="page-title">Discord 예약 이벤트</h1><p className="support-text">확정된 게임 약속을 친구 Discord 서버의 예약 이벤트로 게시합니다.</p><Link className="button button-ghost button-compact" to="/admin/discord-channel-status">채널 응답 현황 관리</Link></header>
      <Card aria-labelledby="discord-publication-settings-title" className="stack-small">
        <CardHeader><div className="settings-title-row"><h2 className="section-title" id="discord-publication-settings-title">게시 설정</h2><Badge tone={enabled ? 'success' : 'neutral'}>{enabled ? '게시 켜짐' : '게시 꺼짐'}</Badge></div><p className="support-text">활성화하면 게시 요청을 허용합니다. 게시할 때 봇 연결과 권한을 확인합니다.</p></CardHeader>
        <dl className="proposal-summary"><div><dt>Discord 서버</dt><dd>{settings.guildId ?? settings.configuration.guildId ?? '아직 설정하지 않음'}</dd></div><div><dt>공개 주소</dt><dd>{settings.publicOrigin ?? settings.configuration.publicOrigin ?? '아직 설정하지 않음'}</dd></div><div><dt>봇 계정 확인</dt><dd>{settings.verifiedBotUserId ? '확인됨' : '확인 전'}</dd></div></dl>
        {settings.rateLimitedUntil ? <RateLimitNotice key={settings.rateLimitedUntil} until={settings.rateLimitedUntil} /> : null}
        {!enabled ? <label className="field discord-exposure-check"><span><input checked={exposureAcknowledged} disabled={busy} onChange={(event) => setExposureAcknowledged(event.target.checked)} type="checkbox" /> 서버 전체 공개 범위를 확인했습니다.</span><span className="field-help">서버 멤버는 게임명, 모집 설명, 확정 시각, 확정 참가자 전원의 Discord 멘션과 모집 상세 링크를 볼 수 있습니다.</span></label> : <p className="support-text">서버 멤버에게 게임명, 모집 설명, 확정 시각, 확정 참가자 전원의 Discord 멘션과 모집 상세 링크를 공개합니다. 게시를 끄면 기존 봇 이벤트의 정리를 요청합니다.</p>}
        {error ? <p aria-live="polite" className="field-error" role="alert">{error}</p> : null}
        {message ? <p aria-live="polite" className="support-text">{message}</p> : null}
        {!configured && !enabled ? <p className="field-error" role="alert">서버 환경에 Discord 서버 ID와 HTTPS 공개 주소를 먼저 설정하십시오.</p> : null}
        <div className="settings-actions">{!enabled ? <Button disabled={busy || !exposureAcknowledged} onClick={() => void update(true)}>{pending ? '저장 중' : '게시 켜기'}</Button> : <ConfirmAction action={() => update(false)} description="새 Discord 예약 이벤트 게시를 중지하고, 기존 봇 이벤트의 정리 작업을 요청합니다. 웹의 확정 약속과 참가 정보는 바뀌지 않습니다." disabled={busy} title="Discord 이벤트 게시 끄기"><span>{pending ? '중지 중' : '게시 끄기'}</span></ConfirmAction>}</div>
      </Card>
      <section aria-labelledby="discord-event-binding-list" className="stack-small"><div className="settings-title-row"><h2 className="section-title" id="discord-event-binding-list">게시·복구 작업</h2><Button compact disabled={busy} onClick={() => void refresh()} variant="ghost">최신 상태 확인</Button></div>{settings.bindings.length === 0 ? <Card className="state-panel"><p>아직 Discord 예약 이벤트 작업이 없습니다. 게시를 켠 뒤 새로 확정된 약속부터 대상이 됩니다.</p></Card> : <div className="invitation-list">{settings.bindings.map((binding) => <PublicationBindingCard adoption={adoption} binding={binding} key={binding.id} onAdoptionChange={setAdoption} onAdoptionClose={(bindingId) => { setAdoption(undefined); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-adoption-trigger="${bindingId}"]`)?.focus()) }} onAdoptionOpen={() => undefined} onRequest={requestAction} pending={busy} recreateAcknowledged={duplicateRiskBindingId === binding.id} setRecreateAcknowledged={(checked) => setDuplicateRiskBindingId(checked ? binding.id : undefined)} />)}</div>}</section>
    </main>
  </AppShell>
}

function RateLimitNotice({ until }: { readonly until: string }) {
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    let timer: number | undefined
    const deadline = Date.parse(until)
    function checkDeadline() {
      const remaining = deadline - Date.now()
      if (remaining <= 0) setExpired(true)
      else timer = window.setTimeout(checkDeadline, Math.min(remaining, 2_147_483_647))
    }
    checkDeadline()
    return () => window.clearTimeout(timer)
  }, [until])
  return expired ? null : <p className="support-text">Discord 요청 제한이 {bindingDate(until)}까지 적용됩니다.</p>
}

function publicationStatus(binding: PublicationBinding): { readonly label: string; readonly tone: 'error' | 'neutral' | 'success' | 'warning' } {
  if (binding.cleanupState === 'complete') return { label: '정리 완료', tone: 'success' }
  if (binding.syncState === 'needs_attention' || binding.cleanupState === 'blocked') return { label: '관리자 확인 필요', tone: 'error' }
  if (binding.syncState === 'failed') return { label: '실패', tone: 'error' }
  if (binding.desiredState === 'absent') return { label: '정리 중', tone: 'warning' }
  if (binding.providerEventId && binding.observedState === 'scheduled') return { label: '게시됨', tone: 'success' }
  if (binding.observedState === 'deleted') return { label: '삭제됨', tone: 'error' }
  if (binding.observedState === 'mismatch') return { label: '정보 불일치', tone: 'warning' }
  return { label: '처리 대기', tone: 'warning' }
}

function publicationReason(binding: PublicationBinding): string {
  if (binding.cleanupState === 'complete') return '예약 이벤트 정리가 끝났습니다.'
  if (binding.cleanupState === 'blocked') return '완료하지 못한 정리 작업이 있습니다. Discord 상태를 확인하십시오.'
  if (binding.errorCode === 'configuration_changed') return 'Discord 서버 또는 공개 주소가 바뀌어 관리자의 재확인이 필요합니다.'
  if (binding.syncState === 'needs_attention') return 'Discord의 이전 요청 결과를 안전하게 판정하지 못했습니다.'
  if (binding.syncState === 'failed') return 'Discord 요청이 완료되지 않았습니다. 확인 후 다시 요청할 수 있습니다.'
  if (binding.errorCode === 'publication_disabled') return '게시 설정이 꺼져 기존 이벤트를 정리하고 있습니다.'
  if (binding.desiredState === 'absent') return '이전 예약 이벤트를 정리하는 중입니다.'
  if (binding.observedState === 'deleted') return 'Discord에서 이전 이벤트를 찾지 못했습니다.'
  if (binding.observedState === 'mismatch') return 'Discord 이벤트의 게임·시간·링크가 웹의 약속과 다릅니다.'
  if (binding.providerEventId && binding.observedState === 'scheduled') return 'Discord 예약 이벤트가 게시되어 있습니다.'
  return 'Discord 이벤트 상태를 확인하는 중입니다.'
}

function bindingDate(value: string): string { return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(value)) }

function PublicationBindingCard({ adoption, binding, onAdoptionChange, onAdoptionClose, onAdoptionOpen, onRequest, pending, recreateAcknowledged, setRecreateAcknowledged }: {
  readonly adoption: { readonly bindingId: string; readonly remoteEventUrl: string; readonly ownershipAcknowledged: boolean } | undefined
  readonly binding: PublicationBinding
  readonly onAdoptionChange: (value: { readonly bindingId: string; readonly remoteEventUrl: string; readonly ownershipAcknowledged: boolean } | undefined) => void
  readonly onAdoptionClose: (bindingId: string) => void
  readonly onAdoptionOpen: (event: MouseEvent<HTMLButtonElement>) => void
  readonly onRequest: (binding: PublicationBinding, action: DiscordEventAction, options?: { readonly duplicateRiskAcknowledged?: boolean; readonly remoteEventUrl?: string; readonly remoteOwnershipAcknowledged?: boolean }) => Promise<boolean>
  readonly pending: boolean
  readonly recreateAcknowledged: boolean
  readonly setRecreateAcknowledged: (checked: boolean) => void
}) {
  const status = publicationStatus(binding)
  const adoptionForBinding = adoption?.bindingId === binding.id ? adoption : undefined
  const can = (action: DiscordEventAction) => binding.allowedActions.includes(action)
  const needsRecovery = can('recreate') || can('adopt')
  return <Card className="stack-small"><div className="settings-title-row"><div><h3 className="section-title">{binding.gameName ?? '게임 약속'}</h3><p className="support-text">{bindingDate(binding.startsAt)} · {bindingDate(binding.endsAt)}</p></div><Badge tone={status.tone}>{status.label}</Badge></div><p className="support-text">{publicationReason(binding)}</p><div className="settings-actions">{can('inspect') ? <Button compact disabled={pending} onClick={() => void onRequest(binding, 'inspect')} variant="secondary">상태 확인 요청</Button> : null}{can('retry') ? <Button compact disabled={pending} onClick={() => void onRequest(binding, 'retry')} variant="secondary">다시 시도</Button> : null}{can('restore') ? <Button compact disabled={pending} onClick={() => void onRequest(binding, 'restore')} variant="secondary">복원 요청</Button> : null}{can('cleanup') ? <ConfirmAction action={() => onRequest(binding, 'cleanup')} description="이 약속의 Discord 예약 이벤트 정리를 요청합니다. 웹의 확정 약속과 참가 정보는 바뀌지 않습니다." disabled={pending} title="Discord 이벤트 정리"><span>정리 요청</span></ConfirmAction> : null}</div>{needsRecovery && can('recreate') ? <><label className="field discord-exposure-check"><span><input checked={recreateAcknowledged} disabled={pending} onChange={(event) => setRecreateAcknowledged(event.target.checked)} type="checkbox" /> 기존 생성 결과가 늦게 도착하면 중복 이벤트가 생길 수 있음을 확인했습니다.</span></label><Button disabled={pending || !recreateAcknowledged} onClick={() => void onRequest(binding, 'recreate', { duplicateRiskAcknowledged: true })} variant="secondary">새 이벤트 다시 만들기</Button></> : null}{needsRecovery && can('adopt') && (adoptionForBinding ? <div className="stack-small"><label className="field"><span className="field-label">Discord 이벤트 주소</span><input autoFocus className="field-input" onChange={(event) => onAdoptionChange({ ...adoptionForBinding, remoteEventUrl: event.target.value })} placeholder="https://discord.com/events/..." value={adoptionForBinding.remoteEventUrl} /></label><label className="field discord-exposure-check"><span><input checked={adoptionForBinding.ownershipAcknowledged} onChange={(event) => onAdoptionChange({ ...adoptionForBinding, ownershipAcknowledged: event.target.checked })} type="checkbox" /> 게임과 시간을 확인했고, 이 약속의 봇 소유 이벤트임을 확인했습니다.</span></label><div className="settings-actions"><Button disabled={pending || !adoptionForBinding.remoteEventUrl || !adoptionForBinding.ownershipAcknowledged} onClick={() => void onRequest(binding, 'adopt', { remoteEventUrl: adoptionForBinding.remoteEventUrl, remoteOwnershipAcknowledged: true })}>이 이벤트 연결</Button><Button disabled={pending} onClick={() => onAdoptionClose(binding.id)} variant="ghost">취소</Button></div></div> : <Button compact data-adoption-trigger={binding.id} disabled={pending} onClick={(event) => { onAdoptionOpen(event); onAdoptionChange({ bindingId: binding.id, remoteEventUrl: '', ownershipAcknowledged: false }) }} variant="ghost">기존 이벤트 연결</Button>)}</Card>
}
