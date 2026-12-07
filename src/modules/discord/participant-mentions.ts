// Keep each Discord mention intact and reserve space for anyone who only fits behind the detail link.
export function participantMentions(subjects: readonly string[], budget: number): string {
  const mentions = subjects.filter(id => /^\d{17,20}$/.test(id)).map(id => `<@${id}>`)
  const parts: string[] = []
  let used = 0
  for (const mention of mentions) {
    const remaining = subjects.length - parts.length - 1
    const next = used + (parts.length ? 1 : 0) + mention.length
    if (next + (remaining ? ` 외 ${remaining}명`.length : 0) > budget) break
    parts.push(mention)
    used = next
  }
  const omitted = subjects.length - parts.length
  if (omitted) parts.push(parts.length ? `외 ${omitted}명` : `${omitted}명 · 모집 상세에서 확인`)
  return parts.join(' ')
}
