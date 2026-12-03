export function durationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  if (!hours) return `${remainder}분`
  return remainder ? `${hours}시간 ${remainder}분` : `${hours}시간`
}

const slotMilliseconds = 30 * 60 * 1000

/**
 * Checks whether an already normalized availability response still contains one
 * continuous playable interval from the next half-hour boundary onward.
 */
export function hasSufficientAvailabilityDuration(ranges: readonly { readonly startAt: string; readonly endAt: string }[], durationMinutes: number, now: Date): boolean {
  if (ranges.length === 0 || !Number.isFinite(durationMinutes) || durationMinutes <= 0) return false
  const earliestStart = Math.ceil(now.getTime() / slotMilliseconds) * slotMilliseconds
  if (!Number.isFinite(earliestStart)) return false
  const requiredMilliseconds = durationMinutes * 60_000
  return ranges.some((range) => {
    const startAt = new Date(range.startAt).getTime()
    const endAt = new Date(range.endAt).getTime()
    return Number.isFinite(startAt) && Number.isFinite(endAt)
      && endAt - Math.max(startAt, earliestStart) >= requiredMilliseconds
  })
}
