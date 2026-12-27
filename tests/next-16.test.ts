import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const asked: string[] = []
const player = { player_name: 'ทดสอบ', position: 'MF', team: 'ทีม', province: 'เลย', ovr: 61, pts: 5, pac: 60, sho: null, pas: null, dri: null, def: null }
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: () => ({ select: () => ({ eq: (_: string, id: string) => {
  asked.push(id)
  return { maybeSingle: async () => ({ data: id === 'p1' ? player : null }) }
} }) }) }) }))
vi.mock('next/og', () => ({ ImageResponse: class { constructor(public drawn: unknown) {} } }))

// Next 16 hands the picture a promise of the page's address. Read as a plain object it looked for player `undefined`
// and every shared profile got the same empty card (found in review, 27 Dec 2026).
describe('the picture of a shared player page', () => {
  it('is drawn for the player of that page', async () => {
    const { default: picture } = await import('@/app/players/[id]/opengraph-image')
    const { drawn } = await picture({ params: Promise.resolve({ id: 'p1' }) }) as unknown as { drawn: unknown }
    expect(asked).toEqual(['p1'])
    expect(JSON.stringify(drawn)).toContain('ทดสอบ')
  })
})

// Next 16 builds for Safari 16.4 and later unless told otherwise, and an iPhone that stops at iOS 15 could then read none
// of the app's scripts. The list is what Next 15.5 built for (27 Dec 2026).
it('the app is still built for the older phones', () => {
  const { browserslist } = JSON.parse(readFileSync('package.json', 'utf8')) as { browserslist: string[] }
  expect(browserslist).toEqual(expect.arrayContaining(['chrome 64', 'safari 12']))
})
