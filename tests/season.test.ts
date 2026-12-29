import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sourceFiles } from './source-files'

// lib/season.ts is the one place that says which season it is (AGENTS.md).
const season = async (value?: string) => {
  vi.resetModules()
  vi.stubEnv('NEXT_PUBLIC_ACTIVE_SEASON', value)
  return (await import('@/lib/season')).ACTIVE_SEASON
}
afterEach(() => vi.unstubAllEnvs())

describe('the active season', () => {
  it('is 2027 where the environment names none, or leaves it empty', async () => {
    expect(await season()).toBe('2027')
    expect(await season(' ')).toBe('2027')
  })

  it('is the one the environment names, where it names one', async () => {
    expect(await season('2026')).toBe('2026')
  })

  it('is not written as a year anywhere else in the app', () => {
    // Comments and full dates (2026-07-12, 23 Oct 2026) say when something was; any other year is a season.
    const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{])\/\/.*$/gm, '$1')
    const year = /(?<!(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) )\b202[5-9]\b(?!-\d)/
    const offenders = sourceFiles(['app', 'lib', 'components']).filter(path => year.test(code(readFileSync(path, 'utf8'))))
    expect(offenders).toEqual(['lib/season.ts'])
  })
})
