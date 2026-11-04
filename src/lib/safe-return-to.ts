export function safeReturnTo(value: string | undefined, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback

  let normalized = value
  for (let index = 0; index < 4; index += 1) {
    try {
      const decoded = decodeURIComponent(normalized)
      if (decoded === normalized) break
      normalized = decoded
    } catch {
      return fallback
    }
  }
  if (!normalized.startsWith('/') || normalized.startsWith('//') || normalized.includes('\\') || hasControlCharacter(normalized)) return fallback

  const destination = new URL(value, 'http://game-plan.local')
  if (destination.origin !== 'http://game-plan.local' || !destination.pathname.startsWith('/')) return fallback
  return value
}

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0)
    return codePoint !== undefined && (codePoint <= 31 || codePoint === 127)
  })
}
