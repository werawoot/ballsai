import { describe, expect, it } from 'vitest'
import { LANDING_PATH, safeNextPath } from '@/lib/safe-next'

// After signing in, a person lands on their role's first page (through /welcome;
// tests/landing.test.ts) unless they were sent to sign in from a specific page. The path must stay on this site: never another origin.
describe('where someone lands after signing in', () => {
  it('is their role\'s first page, which /welcome opens, when no page asked for them to sign in', () => {
    expect(LANDING_PATH).toBe('/welcome')
    expect(safeNextPath(undefined)).toBe('/welcome')
    expect(safeNextPath(null)).toBe('/welcome')
    expect(safeNextPath('')).toBe('/welcome')
  })
  it('goes back to the page that asked for the sign-in', () => {
    expect(safeNextPath('/tournaments/abc')).toBe('/tournaments/abc')
    expect(safeNextPath('/dashboard?pending=2')).toBe('/dashboard?pending=2')
  })
  it('never leaves this site', () => {
    expect(safeNextPath('//evil.example')).toBe('/welcome')
    expect(safeNextPath('https://evil.example')).toBe('/welcome')
    expect(safeNextPath('javascript:alert(1)')).toBe('/welcome')
  })
  it('never leaves this site through a backslash or a control character', () => {
    // Browsers read "/\\host" as "//host": a redirect there goes to another site.
    expect(safeNextPath('/\\evil.example')).toBe('/welcome')
    expect(safeNextPath('/\\/evil.example')).toBe('/welcome')
    expect(safeNextPath('/\tevil.example')).toBe('/welcome')
    expect(safeNextPath('/ok\nSet-Cookie:x')).toBe('/welcome')
  })
})
