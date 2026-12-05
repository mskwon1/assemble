import type { AvailabilityRange } from './availability-editor'

export type TabDraft = { readonly baseline: string; readonly ranges: readonly AvailabilityRange[] }

export function readTabDraft(key: string, baseline: string, period: { startsAt: string; endsAt: string }): TabDraft | undefined {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return
    const draft = JSON.parse(raw)
    const start = Date.parse(period.startsAt)
    const end = Date.parse(period.endsAt)
    if (draft?.baseline === baseline && Array.isArray(draft.ranges) && draft.ranges.every((range: AvailabilityRange | null) => {
      if (typeof range?.startAt !== 'string' || typeof range.endAt !== 'string') return false
      const from = Date.parse(range.startAt)
      const to = Date.parse(range.endAt)
      return start <= from && from < to && to <= end && from % 1_800_000 === 0 && to % 1_800_000 === 0
    })) return draft
    sessionStorage.removeItem(key)
  } catch { /* The explicit server save remains available when tab storage is disabled. */ }
}

export function writeTabDraft(key: string, draft?: TabDraft) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft))
    else sessionStorage.removeItem(key)
  } catch { /* Browsers can deny storage or run out of space. */ }
}

export function clearSavedTabDraft(key: string, saved: TabDraft) {
  try {
    // A reply from a page we already left must not clear a newer edit.
    if (sessionStorage.getItem(key) === JSON.stringify(saved)) sessionStorage.removeItem(key)
  } catch { /* Storage is optional. */ }
}
