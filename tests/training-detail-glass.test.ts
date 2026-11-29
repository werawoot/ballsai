import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Owner, 29 Nov 2026 ("ธีมไม่ตรงครับ", iPhone screenshot of a programme): /training moved to the
// light glass design (ADR-014), but a programme, its start and session pages and a drill page
// kept the dark matchday theme. They move together; only the look changes.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

describe.each([
  ['a programme', 'app/training/[programId]/page.tsx', '../../glass.css', '../training-detail-glass.css'],
  ['its start page', 'app/training/[programId]/start/page.tsx', '../../../glass.css', '../../training-detail-glass.css'],
  ['its session', 'app/training/[programId]/session/page.tsx', '../../../glass.css', '../../training-detail-glass.css'],
  ['a drill', 'app/training/drills/[drillId]/page.tsx', '../../../glass.css', '../../training-detail-glass.css'],
])('%s on the light glass design', (_name, file, glass, detail) => {
  const page = read(file)
  it('opts in with the glass scene over the blurred grass, not the dark matchday theme', () => {
    expect(page).toMatch(/<main className="bds-page tr gl gl-scene" style=\{glassSceneStyle\(/)
    expect(page).not.toContain('ui-matchday')
  })
  it('loads the glass styles after the old training styles', () => {
    expect(page.indexOf(`import '${glass}'`)).toBeGreaterThan(page.indexOf("training.css'"))
    expect(page.indexOf(`import '${detail}'`)).toBeGreaterThan(page.indexOf(`import '${glass}'`))
  })
})

describe('the programme head', () => {
  it('shows the same real photo as the programme card on /training', () => {
    expect(read('app/training/[programId]/page.tsx')).toContain('PROGRAM_PHOTOS[program.id]?.src ?? drillImage(program.cover)')
  })
})

describe('training-detail-glass.css', () => {
  const css = read('app/training/training-detail-glass.css')
  it('scopes every rule to an opted-in page, so the profile card that shares training.css keeps its look', () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').replace(/@supports[^{]*\{/g, '').split('}').map(part => part.trim()).filter(part => part.includes('{'))
    expect(rules.length).toBeGreaterThan(20)
    for (const rule of rules) expect(rule.split('{')[0].split(',').every(selector => selector.includes('.tr.gl')), rule).toBe(true)
  })
  it('keeps the pain question above the bottom nav: the nav steps aside while it is open (review, 29 Nov 2026)', () => {
    expect(css).toContain('body:has(.tr.gl .tr-gate) .bds-nav { visibility: hidden; }')
  })
  it('keeps the "stop, it hurts" screen red, not the success green', () => {
    expect(css).toMatch(/\.tr\.gl \.tr-big\.is-rest \{[^}]*color: #B91C1C/)
  })
  it('makes the one thing to do green, not red', () => {
    expect(css).toMatch(/\.tr\.gl \.ui-btn-primary[^{]*\{[^}]*background: var\(--gl-green\)/)
  })
})
