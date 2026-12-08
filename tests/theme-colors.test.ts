import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('../design/tokens.css', import.meta.url), 'utf8')

function luminance(hex: string) {
  function linear(start: number) {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5)
}

it.each(['dark', 'light'])('%s palette keeps text and control boundaries distinguishable', theme => {
  const selector = theme === 'dark' ? ':root {' : ':root[data-theme="light"] {'
  const rules = css.split(selector)[1]?.split('}')[0]
  if (!rules) throw new Error(`Missing palette for ${theme}`)
  const tokens = new Map<string, number>()
  for (const [, name, value] of rules.matchAll(/--([\w-]+): (#[\da-f]{6});/gi)) {
    if (name && value) tokens.set(name, luminance(value))
  }
  function check(ink: string, paper: string, minimum: number) {
    const a = tokens.get(ink)
    const b = tokens.get(paper)
    if (a === undefined || b === undefined) throw new Error(`Missing theme color for ${ink} or ${paper}`)
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    expect(ratio, `${ink} on ${paper}`).toBeGreaterThanOrEqual(minimum)
  }
  for (const surface of ['background', 'surface', 'surface-muted']) {
    check('foreground', surface, 4.5)
    check('muted-foreground', surface, 4.5)
    check('control-border', surface, 3)
  }
  for (const status of ['success', 'warning', 'destructive']) check(status, status + '-soft', 4.5)
  check('selection-foreground', 'selection', 4.5)
  check('destructive-foreground', 'destructive', 4.5)
  check('primary-foreground', 'primary', 4.5)
  check('primary-foreground', 'primary-hover', 4.5)
})
