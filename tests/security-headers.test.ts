import { describe, expect, it } from 'vitest'
import nextConfig from '../next.config.js'

// T73 (owner, 26 Dec 2026): no other site may show our pages inside its own, where someone, often a
// child, could be led to press a button they cannot see. The live headers are checked by
// scripts/smoke-public-pages.mjs and scripts/e2e/leave-and-install-flow.mjs.
const rules = await (nextConfig as { headers: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]> }).headers()

describe('every response', () => {
  it('is covered by one rule for the whole site', () => {
    expect(rules.map(rule => rule.source)).toEqual(['/:path*'])
  })

  it('refuses to be framed, to be read as another type, and to tell other sites which page a person came from', () => {
    expect(Object.fromEntries(rules[0].headers.map(({ key, value }) => [key, value]))).toEqual({
      'Content-Security-Policy': "frame-ancestors 'none'",
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    })
  })
})
