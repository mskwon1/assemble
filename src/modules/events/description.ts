export const maximumEventDescriptionLength = 500
export const eventDescriptionError = 'Event description is invalid.'

export function normalizeDescription(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || value.includes('\0')) throw new Error(eventDescriptionError)
  const normalized = value.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return null
  if (Array.from(normalized).length > maximumEventDescriptionLength) throw new Error(eventDescriptionError)
  return normalized
}
