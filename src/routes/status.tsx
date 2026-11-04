import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/status')({ component: StatusPage })

function StatusPage() {
  return <main>서비스 준비 중</main>
}
