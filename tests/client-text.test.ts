import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import globalError from '@/messages/global-error.json'
import th from '@/messages/th.json'
import { loadWithRetry } from '@/lib/load-with-retry'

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

  it('is asked for early: the import is written inside dynamic(), where the compiler sees it', () => {
    for (const locale of ['th', 'en']) expect(source).toContain(`dynamic(() => import('@/messages/${locale}.json')`)
  })

  it('tries again on a weak network, then gives up with the error', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('text')
    await expect(loadWithRetry(load, [0, 0])).resolves.toBe('text')
    expect(load).toHaveBeenCalledTimes(2)
    const never = vi.fn().mockRejectedValue(new Error('offline'))
    await expect(loadWithRetry(never, [0, 0])).rejects.toThrow('offline')
    expect(never).toHaveBeenCalledTimes(3)
    expect(source).toContain('delete loading[locale]')
  })

  it('leaves the last-resort error page with its own few words, the same as the app\'s', () => {
    expect(readFileSync('app/global-error.tsx', 'utf8')).not.toContain("from '@/messages/th.json'")
    expect(th.fallback).toMatchObject(globalError)
  })
})
