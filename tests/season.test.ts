import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sourceFiles } from './source-files'

// lib/season.ts is the one place that says which season it is (AGENTS.md).
afterEach(() => vi.unstubAllEnvs())

describe('the active season', () => {
  // Vercel still held 2026 for Staging on 29 Dec 2026, and a new season would not have reached it.
  it('is the year in the file, whatever the environment says', async () => {
    vi.stubEnv('NEXT_PUBLIC_ACTIVE_SEASON', '2026')
    vi.resetModules()
    expect((await import('@/lib/season')).ACTIVE_SEASON).toBe('2027')
  })

  it('is not written as a year anywhere else in the app', () => {
    // Comments and full dates (2026-07-12, 23 Oct 2026) say when something was; any other year is a season.
    const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{])\/\/.*$/gm, '$1')
    const year = /(?<!(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) )\b202[5-9]\b(?!-\d)/
    const offenders = sourceFiles(['app', 'lib', 'components']).filter(path => year.test(code(readFileSync(path, 'utf8'))))
    expect(offenders).toEqual(['lib/season.ts'])
  })
})
