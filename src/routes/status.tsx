import { createFileRoute } from '@tanstack/react-router'
import { getServerTime } from '../server/time.functions'

export const Route = createFileRoute('/status')({ loader: () => getServerTime(), component: StatusPage })

function StatusPage() {
  return <main aria-label="서비스 상태">서비스 준비 중 · 서버 시간: {Route.useLoaderData()}</main>
}
