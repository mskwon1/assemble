import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppShell } from '../../components/layout/app-shell'
import { Avatar } from '../../components/ui/avatar'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import type { DirectoryTab, JoinLinkRow, RecruitmentRow } from '../../modules/identity/admin-directory.server'
import { getAdminDirectory, getViewer, issueInvitation, issueSharedInvitation, revealSharedInvitation, revokeInvitation } from '../../server/identity.functions'

const tabs = { members: '어셈블 회원', links: '가입 링크', recruitment: '모집 초대' }
const statusLabels: Record<DirectoryTab,Record<string,string>> = {
  members: {active:'활성',inactive:'비활성',pending:'가입 대기'},
  links: {available:'사용 가능',used:'사용·연결',expired:'만료',revoked:'회수'},
  recruitment: {none:'미참가',current:'참가 중',left:'참가 후 이탈'},
}
const linkKinds = { shared: '서버 공용', general: '일반 초대', self: '직접 가입', admin: '서버 관리자 설정', recruitment: '모집 연계 초대' }
const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' })
const formatDate = (value: string) => date.format(new Date(value))
const delivery: Record<string,string> = {
  scheduled: 'DM 발송 대기', leased: 'DM 처리 중', retry_wait: 'DM 재시도 대기',
  paused_readiness: 'DM 수신 설정 대기', paused_provider: 'DM 발송 일시 중지', blocked_unsupported_kind: 'DM 처리 보류',
  delivered: 'DM 전달됨', failed_terminal: 'DM 발송 실패', cancelled: 'DM 발송 취소',
  issued: '링크 발급됨', linked: '회원 연결됨', revoked: '링크 회수됨', expired: '링크 만료됨',
}

function linkStatus(link: JoinLinkRow) {
  if (link.revokedAt) return '회수됨'
  if (link.consumedAt) return link.kind === 'recruitment' ? '회원 연결됨' : '사용됨'
  return Date.parse(link.expiresAt) <= Date.now() ? '만료됨' : '사용 가능'
}

export const Route = createFileRoute('/admin/invitations')({
  validateSearch: (search: Record<string,unknown>): { tab?: DirectoryTab; page?: number; q?: string; status?: string } => ({
    ...(search.tab === 'members' || search.tab === 'recruitment' ? { tab: search.tab } : {}),
    ...(typeof search.page === 'number' && Number.isSafeInteger(search.page) && search.page > 1 && search.page <= 1_000_000 ? {page:search.page} : {}),
    ...(typeof search.status === 'string' && Object.hasOwn(statusLabels[search.tab === 'members' || search.tab === 'recruitment' ? search.tab : 'links'], search.status) ? {status:search.status} : {}),
    ...(typeof search.q === 'string' && search.q.trim() ? { q: search.q.trim().slice(0,100) } : {}),
  }),
  loaderDeps: ({search}) => ({ tab: search.tab ?? 'links', page: search.page ?? 1, query: search.q ?? '', status: search.status }),
  loader: { staleReloadMode:'blocking', handler: async ({deps}) => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/admin/invitations' } })
    if (viewer.role !== 'admin') throw redirect({ to: '/' })
    return { viewer, data: await getAdminDirectory({data:deps}), ...deps }
  } },
  component: Directory,
})

function RecruitmentItem({item}: {item: RecruitmentRow}) {
  const participation = {current:'참가 중', left:'참가 후 이탈', none:'미참가'}[item.participation]
  return <li className="directory-item">
    <div className="directory-copy">
      <strong>{item.target}</strong>
      {item.removed ? <span>{item.game} · 제거된 모집</span> : <Link to="/parties/$eventId" params={{eventId:item.eventId}}>{item.game}</Link>}
      <span className="support-text">초대자 {item.issuer ?? '기록 없음'} · {formatDate(item.createdAt)}</span>
    </div>
    <div className="directory-badges"><Badge>{delivery[item.state] ?? '상태 미확인'}</Badge><Badge tone={item.participation === 'current' ? 'success' : 'neutral'}>{participation}</Badge></div>
  </li>
}

function Directory() {
  const initial = Route.useLoaderData()
  return <AppShell viewer={initial.viewer}><DirectoryContent key={initial.viewer.id + initial.tab}/></AppShell>
}

function DirectoryContent() {
  const { viewer, data, tab, page, query, status: filterStatus } = Route.useLoaderData()
  const navigate = Route.useNavigate()
  const router = useRouter()
  const [issued, setIssued] = useState<{id:string;url:string}>()
  const [revealed, setRevealed] = useState<{id:string;url:string}>()
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState<string>()
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  const workspace = viewer.workspaces.find(w => w.id === viewer.workspaceId)?.name
  const filters = { tab, q:query || undefined, status:filterStatus }
  async function issue(shared = false) {
    setPending(shared ? 'shared' : 'issue'); setMessage(undefined); setError(undefined)
    try {
      const invitation = shared ? await issueSharedInvitation() : await issueInvitation()
      setIssued(invitation)
      setRevealed(undefined)
      setMessage(shared ? '공용 링크를 발급했습니다. 가입 링크 목록에서 다시 볼 수 있습니다.' : '새 초대를 발급했습니다. 링크는 지금 한 번만 표시됩니다.')
      if (page > 1 || query || filterStatus) await navigate({search:{}})
      await router.invalidate()
    } catch { setError('초대 발급 결과를 확인할 수 없습니다. 목록을 다시 확인하십시오.') }
    finally { setPending(undefined) }
  }
  async function reveal(id: string) {
    setPending(id); setMessage(undefined); setError(undefined); setRevealed(undefined); setIssued(undefined)
    try {
      const url = await revealSharedInvitation({ data: { invitationId: id } })
      setRevealed({ id, url })
    } catch { setError('공용 링크를 열 수 없습니다. 링크 상태와 관리자 권한을 확인하십시오.') }
    finally { setPending(undefined) }
  }
  async function revoke(id: string) {
    setPending(id); setMessage(undefined); setError(undefined)
    try {
      await revokeInvitation({ data: { invitationId: id } })
      if (issued?.id === id) setIssued(undefined)
      if (revealed?.id === id) setRevealed(undefined)
      setMessage('초대를 회수했습니다.')
      await router.invalidate()
    } catch { setError('초대를 회수하지 못했습니다. 이미 사용되었거나 상태가 바뀌었을 수 있습니다.') }
    finally { setPending(undefined) }
  }
  async function copy(url: string) {
    try { await navigator.clipboard.writeText(url); setMessage('초대 링크를 복사했습니다.') }
    catch { setError('링크를 선택해 직접 복사하십시오.') }
  }
  return <main className="page stack settings-page">
    <header className="stack-small"><p className="eyebrow">{workspace ?? '현재 서버'} · 관리자 전용</p><h1 className="page-title">회원·초대 관리</h1>
      <Link className="directory-crosslink" to="/admin/recruitments">모집 관리</Link></header>
    <nav aria-label="회원·초대 현황" className="moderation-filters">{(Object.keys(tabs) as DirectoryTab[]).map(key =>
      <Link key={key} to="/admin/invitations" search={key === 'links' ? {} : {tab:key}} aria-current={key === tab ? 'page' : undefined}
        className={`button button-compact button-${key === tab ? 'primary' : 'secondary'}`}>{tabs[key]}</Link>)}</nav>
    {tab === 'links' && <Card className="stack-small">
      <div className="moderation-row"><div><h2 className="section-title">새 친구 초대</h2><p className="support-text">7일 동안 한 번 사용할 수 있습니다.</p></div>
        <Button disabled={!ready || Boolean(pending)} onClick={() => issue()}>{pending === 'issue' ? '초대 발급 중' : '초대 발급'}</Button></div>
      <div className="moderation-row"><div><h2 className="section-title">서버 공용 가입 링크</h2>
        <p className="support-text">{workspace ?? '이 서버'}의 Discord 멤버가 7일 동안 같은 링크로 가입할 수 있습니다.</p></div>
        <Button variant="secondary" disabled={!ready || Boolean(pending)} onClick={() => issue(true)}>{pending === 'shared' ? '공용 링크 발급 중' : '공용 링크 발급'}</Button></div>
      {issued && <InvitationAddress label="방금 발급한 초대 링크" url={issued.url} onCopy={copy} />}
    </Card>}
    {message && <p role="status" className="support-text">{message}</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <section className="stack-small" aria-labelledby="directory-results">
      <h2 className="section-title" id="directory-results">{tabs[tab]} {query && '검색 결과 '}{data.total}{tab === 'members' ? '명' : '건'}</h2>
      <form key={query} className="directory-search" onSubmit={event=>{
        event.preventDefault()
        const q = String(new FormData(event.currentTarget).get('q') ?? '').trim()
        void navigate({search:{tab,q:q || undefined}})
      }}>
        <input className="field-input" type="search" name="q" aria-label="현황 검색" maxLength={100} defaultValue={query}
          placeholder={tab === 'members' ? '회원 이름' : '대상, 초대자 또는 게임 이름'}/>
        <Button variant="secondary" type="submit">검색</Button>
        {query && <Link to="/admin/invitations" search={{tab}} className="button button-ghost">초기화</Link>}
      </form>
      {Object.keys(data.counts).length > 0 && <nav aria-label="상태별 현황" className="directory-statuses">
        <Link to="/admin/invitations" search={{tab,q:query || undefined}} aria-current={!filterStatus ? 'page' : undefined}>전체 {Object.values(data.counts).reduce((sum,n)=>sum+n,0)}</Link>
        {Object.entries(statusLabels[tab]).filter(([key])=>Boolean(data.counts[key])).map(([key,label])=>
          <Link key={key} to="/admin/invitations" search={{tab,q:query || undefined,status:key}} aria-current={key === filterStatus ? 'page' : undefined}>{label} {data.counts[key]}</Link>)}
      </nav>}
      {data.items.length === 0 ? <Card><p>{query ? '검색 결과가 없습니다.' : '표시할 기록이 없습니다.'}</p></Card> :
        <Card><ul className="directory-list">
          {data.tab === 'members' && data.items.map(member=><li key={member.id} className="directory-item"><div className="directory-person">
            <Avatar name={member.name} src={member.image ?? undefined}/><div className="directory-copy"><strong>{member.name}</strong>
              <span className="support-text">가입 {formatDate(member.createdAt)}</span></div></div>
            <div className="directory-badges"><Badge>{member.role === 'admin' ? '관리자' : '일반 회원'}</Badge>
              <Badge tone={member.status === 'active' ? 'success' : 'neutral'}>{member.status === 'active' ? '활성' : member.status === 'inactive' ? '비활성' : member.status === 'pending' ? '가입 대기' : '상태 미확인'}</Badge></div></li>)}
          {data.tab === 'links' && data.items.map(link=>{
            const status = linkStatus(link)
            const target = link.target ?? (link.kind === 'shared' ? '모든 서버 멤버' : link.kind === 'general' ? '대상 미지정' : link.kind === 'self' ? '가입 명령 실행자' : link.kind === 'admin' ? '서버 설정자' : '대상 기록 없음')
            const issuer = link.kind === 'self' ? '직접 가입' : link.kind === 'admin' ? '서버 설치' : link.issuer ?? '기록 없음'
            return <li key={link.id} className="directory-item"><div className="directory-copy"><strong>{target} · {linkKinds[link.kind]}</strong>
              {link.kind === 'shared' && <span>신규 가입 {link.joinedCount}명</span>}{link.game && <span>{link.game}</span>}<span className="support-text">발급자 {issuer} · 발급 {formatDate(link.createdAt)}</span>
              <span className="support-text">{link.revokedAt ? '회수 '+formatDate(link.revokedAt) : link.consumedAt ? status+' '+formatDate(link.consumedAt) : '만료 '+formatDate(link.expiresAt)}</span>
              {link.kind === 'shared' && status === '사용 가능' && revealed?.id === link.id && <InvitationAddress label="공용 가입 링크 주소" url={revealed.url} onCopy={copy} />}</div>
              <div className="directory-badges"><Badge tone={status === '사용 가능' ? 'success' : 'neutral'}>{status}</Badge>
                {link.kind === 'shared' && status === '사용 가능' && <Button compact variant="secondary" disabled={!ready || Boolean(pending)}
                  onClick={() => revealed?.id === link.id ? setRevealed(undefined) : void reveal(link.id)}>{revealed?.id === link.id ? '주소 닫기' : '링크 보기'}</Button>}
                {status === '사용 가능' && <Button compact variant="destructive" disabled={!ready || Boolean(pending)} onClick={()=>revoke(link.id)}>회수</Button>}</div></li>
          })}
          {data.tab === 'recruitment' && data.items.map(item=><RecruitmentItem key={item.channel+item.id} item={item}/>)}
        </ul></Card>}
      {(page > 1 || page*data.pageSize < data.total) && <nav aria-label="현황 페이지" className="moderation-filters">
        {page > 1 && <Link className="button button-secondary" to="/admin/invitations" search={{...filters,page:page-1}}>이전</Link>}
        {page*data.pageSize < data.total && <Link className="button button-secondary" to="/admin/invitations" search={{...filters,page:page+1}}>다음</Link>}
      </nav>}
    </section>
  </main>
}

function InvitationAddress({ label, url, onCopy }: { label: string; url: string; onCopy: (url: string) => Promise<void> }) {
  return <div className="issued-invitation"><label className="field"><span className="field-label">{label}</span>
    <input className="field-input" value={url} readOnly onFocus={event => event.currentTarget.select()} /></label>
    <Button onClick={() => void onCopy(url)} variant="secondary">링크 복사</Button></div>
}
