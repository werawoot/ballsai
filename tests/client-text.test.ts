import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// 24 Dec 2026: every page carried a copy of the whole app's text (about 50 KB). It is now one script
// a language that the browser keeps (components/ClientText.tsx).
describe('the text of client components', () => {
  const layout = readFileSync('app/layout.tsx', 'utf8')
  const source = readFileSync('components/ClientText.tsx', 'utf8')

  it('is not written into each page', () => {
    // next-intl's own provider, rendered by a server component, puts every message in the page.
    expect(layout).not.toContain('NextIntlClientProvider')
    expect(layout).toContain('<ClientText locale={locale}>')
    expect(source.startsWith("'use client'")).toBe(true)
  })

  it('loads only the language shown, with the time zone the server uses', () => {
    expect(source).not.toMatch(/^import (?!type).*messages\//m)
    const zone = /timeZone: '([^']+)'/.exec(readFileSync('i18n/request.ts', 'utf8'))?.[1]
    expect(source).toContain(`timeZone="${zone}"`)
  })
})
