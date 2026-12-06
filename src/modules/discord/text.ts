export function escapedDescription(value: string): string { return value.replace(/([\\`*_~|>])/g, '\\$1') }
export function takeText(value: string, maximumLength: number): string {
  let result = ''
  for (const character of value) {
    if (result.length + character.length > maximumLength) break
    result += character
  }
  return result
}
