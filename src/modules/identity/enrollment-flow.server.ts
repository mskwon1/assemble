import { createHash } from 'node:crypto'

export function enrollmentFlow(intentId: string): string {
  return createHash('sha256').update(intentId).digest('hex')
}

export function enrollmentCookieName(flow: string): string {
  return 'hanpanhaja_enrollment_' + flow
}

export function boundEnrollmentIntent(flow: string, cookieHeader: string | null): string | undefined {
  if (!/^[a-f0-9]{64}$/.test(flow)) return undefined
  const prefix = enrollmentCookieName(flow) + '='
  const cookies = cookieHeader?.split(';').map(part => part.trim()).filter(part => part.startsWith(prefix))
  if (cookies?.length !== 1) return undefined
  const intent = cookies[0]!.slice(prefix.length)
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(intent) || enrollmentFlow(intent) !== flow) return undefined
  return intent
}
