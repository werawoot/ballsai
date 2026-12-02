import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Owner's test run, 2 Dec 2026: on /training the running tab's "บันทึก" button was the old dark red.
// /training moved to glass (ADR-014) before the running tab was added, so training-glass.css had no
// rule for the shared buttons. The one thing to do is green there too; every rule stays under .tg.gl.
const css = readFileSync(new URL('../app/training/training-glass.css', import.meta.url), 'utf8')

describe('buttons on /training (the running tab)', () => {
  it('makes the primary action green, with navy text', () => {
    expect(css).toMatch(/\.tg\.gl \.ui-btn-primary \{[^}]*background: var\(--gl-green\);[^}]*color: var\(--gl-navy\)/)
  })
  it('makes the secondary buttons white glass with navy text', () => {
    expect(css).toMatch(/\.tg\.gl \.ui-btn-ghost \{[^}]*color: var\(--gl-navy\)/)
  })
})
