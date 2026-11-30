import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { AppShell } from '../components/layout/app-shell'
import { Card } from '../components/ui/card'

const getInstallUrl = createServerFn({ method: 'GET' }).handler(() => {
  const applicationId = process.env.DISCORD_APPLICATION_ID
  if (!applicationId || !/^\d{17,20}$/.test(applicationId) || process.env.DISCORD_WORKSPACE_REGISTRATION_ENABLED !== 'true') return null
  // View channel, send messages, embed links, read history, create and edit the bot's own events.
  const permissions = (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n) | (1n << 44n)
  const url = new URL('https://discord.com/oauth2/authorize')
  url.search = new URLSearchParams({
    client_id: applicationId, integration_type: '0', scope: 'bot applications.commands', permissions: permissions.toString(),
  }).toString()
  return url.toString()
})

export const Route = createFileRoute('/install')({
  head: () => ({ meta: [{ title: '서버에 하면하지 추가' }] }),
  loader: () => getInstallUrl(),
  component: Install,
})

function Install() {
  const url = Route.useLoaderData()
  return <AppShell showNavigation={false}>
    <main className="page stack login-page">
      <Card className="stack-small">
        <h1 className="page-title">서버에 하면하지 추가</h1>
        <ol className="stack-small">
          <li>Discord의 ‘서버 관리’ 권한이 있는 계정으로 설치할 서버를 선택합니다.</li>
          <li>모집을 운영할 텍스트 채널에서 <strong>/하면하지설정</strong>을 실행하고 그 채널을 선택합니다.</li>
          <li>처음 설정한 관리자에게만 보이는 초대 링크를 열어 Discord로 로그인합니다. 이후 웹의 ‘초대 관리’에서 서버 멤버를 초대할 수 있습니다.</li>
        </ol>
        {url ? <>
          <a className="button button-primary" href={url}>Discord에서 서버 선택</a>
          <details>
            <summary>Discord에서 서버 선택 화면이 열리지 않습니까?</summary>
            <p className="support-text">Discord 앱이나 일반 브라우저에서 이 설치 페이지를 다시 여십시오. 이미 하면하지를 쓰는 서버에 계신다면 봇의 프로필을 열고 ‘앱 추가’ → ‘서버에 추가’를 눌러 설치할 서버를 선택할 수도 있습니다.</p>
          </details>
        </> :
          <p className="support-text">현재 새 서버 등록이 닫혀 있습니다.</p>}
      </Card>
    </main>
  </AppShell>
}
