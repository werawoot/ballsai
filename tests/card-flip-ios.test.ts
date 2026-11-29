import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Owner's iPhone, 29 Nov 2026: a flipped Player Card showed the front face mirrored through the
// back. iOS Safari ignores backface-visibility when a face holds a backdrop-filter (.pc-chip), so
// the face that is turned away must also be hidden with visibility, switched at mid-turn.
const css = readFileSync('app/card/card.css', 'utf8').replace(/\s+/g, ' ')

describe('the flipped Player Card on iOS Safari', () => {
  it('hides the front once the card is flipped, and the back while it is not', () => {
    expect(css).toMatch(/\.pc-tilt\.is-flipped \.pc-face, \.pc-tilt:not\(\.is-flipped\) \.pc-back \{ visibility: hidden; \}/)
  })

  // The flip eases with cubic-bezier(.2,.8,.2,1), so it is edge-on early: about .087s of .6s
  // forward and .07s back (code review, 29 Nov 2026), not at half the time.
  it('switches the faces when the card is edge-on, about .08s into the eased flip', () => {
    expect(css).toMatch(/\.pc-card \{[^}]*transition: visibility 0s \.08s;/)
  })

  it('switches at once when motion is reduced', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.pc-flipper, \.pc-card \{ transition: none; \}/)
  })
})
