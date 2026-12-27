import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { tappedUrl } from '@/lib/site-nav'

const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false }
const link = (href: string | null, more = {}) => ({ href, target: null, download: false, noProgress: false, ...more })
const here = 'https://doensai.com/card?tab=mine'

describe('a tapped link answers (owner, 26 Dec 2026)', () => {
  it('for another page, and for a tab that changes only the query', () => {
    expect(tappedUrl(click, link('/today'), here)).toBe('/today')
    expect(tappedUrl(click, link('/card?tab=collection'), here)).toBe('/card?tab=collection')
  })

  it('not for this very address, a section of it, another site, a new tab, a download or a key held down', () => {
    for (const href of ['/card?tab=mine', '#pc-improve', '/card?tab=mine#top', 'https://example.com/', 'tel:191', null]) expect(tappedUrl(click, link(href), here), String(href)).toBeNull()
    expect(tappedUrl(click, link('/today', { target: '_blank' }), here)).toBeNull()
    expect(tappedUrl(click, link('/today', { download: true }), here)).toBeNull()
    expect(tappedUrl(click, link('/today', { noProgress: true }), here)).toBeNull()
    expect(tappedUrl({ ...click, metaKey: true }, link('/today'), here)).toBeNull()
  })

  it('stands still for a device that asks for less motion', () => {
    const css = readFileSync('app/globals.css', 'utf8')
    expect(css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce) {\n  .bds-route-progress'))).toContain('a[data-going] { animation:none')
  })
})
