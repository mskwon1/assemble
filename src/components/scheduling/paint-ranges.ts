import type { AvailabilityRange } from './availability-editor'

export function normalizeRanges(
  ranges: readonly AvailabilityRange[],
): readonly AvailabilityRange[] {
  const sorted = ranges
    .map((range) => ({
      end: new Date(range.endAt).getTime(),
      start: new Date(range.startAt).getTime(),
    }))
    .filter((range) => Number.isFinite(range.start) && range.start < range.end)
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const merged: { start: number; end: number }[] = []
  for (const range of sorted) {
    const prior = merged.at(-1)
    if (prior && range.start <= prior.end)
      prior.end = Math.max(prior.end, range.end)
    else merged.push({ ...range })
  }
  return merged.map((range) => ({
    startAt: new Date(range.start).toISOString(),
    endAt: new Date(range.end).toISOString(),
  }))
}

/** Apply absolute KST slots as a union or subtraction; off-screen ranges are preserved. */
export function paintRanges(draft: readonly AvailabilityRange[], strokes: readonly AvailabilityRange[], erase: boolean): readonly AvailabilityRange[] {
  if (!erase) return normalizeRanges([...draft, ...strokes])
  let remaining = normalizeRanges(draft)
  for (const cut of normalizeRanges(strokes)) {
    remaining = remaining.flatMap(range => {
      if (range.endAt <= cut.startAt || range.startAt >= cut.endAt) return [range]
      const parts: AvailabilityRange[] = []
      if (range.startAt < cut.startAt) parts.push({ startAt: range.startAt, endAt: cut.startAt })
      if (range.endAt > cut.endAt) parts.push({ startAt: cut.endAt, endAt: range.endAt })
      return parts
    })
  }
  return remaining
}
