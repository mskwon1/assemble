import { createFileRoute } from '@tanstack/react-router'
import { getServerTime } from '../server/time.functions'

export const Route = createFileRoute('/')({
  loader: () => getServerTime(),
  component: Home,
})

function Home() {
  const serverTime = Route.useLoaderData()

  return (
    <main>
      <h1>게임 약속</h1>
      <p>친구들과 함께할 게임 시간을 정합니다.</p>
      <p aria-label="서버 시간">서버 시간: {serverTime}</p>
    </main>
  )
}
