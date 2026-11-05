import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getViewerForRequest } from './identity.functions.js'
function range(value: unknown): { readonly startsAt: string; readonly endsAt: string } { if (!value || typeof value !== 'object' || !('startsAt' in value) || !('endsAt' in value) || typeof value.startsAt !== 'string' || typeof value.endsAt !== 'string') throw new Error('캘린더 기간을 다시 확인해 주세요.'); return { startsAt: value.startsAt, endsAt: value.endsAt } }
export const listConfirmedCalendar = createServerFn({ method: 'GET' }).validator(range).handler(async ({ data }) => { const viewer = await getViewerForRequest(getRequest()); if (!viewer) throw new Error('로그인이 필요합니다.'); const { listConfirmedSchedules } = await calendarModule(); return listConfirmedSchedules(viewer.id, data) })
const calendarModule = createServerOnlyFn(() => import('../modules/events/calendar.js'))
