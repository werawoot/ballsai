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
    const year = /season\w*['"]?\s*(?:[:=,]|===?|\?\?|\|\|)\s*['"]20\d\d['"]|คัพ 20\d\d/i
    const offenders = sourceFiles(['app', 'lib', 'components']).filter(path => path !== 'lib/season.ts' && year.test(readFileSync(path, 'utf8')))
    expect(offenders).toEqual([])
  })
})
