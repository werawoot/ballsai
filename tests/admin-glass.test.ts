import { readFileSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The admin area on the light glass design (ADR-014; owner, 3 Dec 2026: "ย้าย admin เป็นธีมใหม่").
// Round A: the shell and menu, and the pages built on classes. Pages that still carry colours inline
// move in later rounds; nothing here reaches outside the opted-in shell.
const read = (path: string) => readFileSync(path, 'utf8')

describe('the admin shell', () => {
  const layout = read('app/admin/layout.tsx')
  it('opts in with the glass scene over the blurred grass, and loads the glass styles after admin.css', () => {
    expect(layout).toContain('<div className="admin-shell gl gl-scene" style={glassSceneStyle(null)}>')
    expect(layout.indexOf("import '../glass.css'")).toBeGreaterThan(layout.indexOf("import './admin.css'"))
    expect(layout.indexOf("import './admin-glass.css'")).toBeGreaterThan(layout.indexOf("import '../glass.css'"))
  })
})

describe('admin-glass.css', () => {
  const css = read('app/admin/admin-glass.css')
  it('scopes every rule to the opted-in shell', () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').replace(/@supports[^{]*\{/g, '').split('}').map(part => part.trim()).filter(part => part.includes('{'))
    expect(rules.length).toBeGreaterThan(40)
    for (const rule of rules) expect(rule.split('{')[0].split(',').every(selector => selector.includes('.admin-shell.gl')), rule).toBe(true)
  })
  it('marks the page you are on in green, not red', () => {
    expect(css).toMatch(/\.admin-shell\.gl \.admin-nav-link-active \{[^}]*background: var\(--gl-green\)/)
  })
  it('keeps the font off the shell, so the pages still to move keep their own (review, 3 Dec 2026)', () => {
    expect(css).not.toMatch(/\.admin-shell\.gl \{[^}]*font-family/)
  })
  it('moves the shared loading and error screens off the old red', () => {
    for (const file of ['app/admin/error.tsx', 'app/admin/loading.tsx']) {
      const screen = read(file)
      expect(screen).toContain('className="admin-state"')
      expect(screen).not.toMatch(/cc0001|style=\{\{/)
    }
  })
  it('moves the Audit Trail head off its dark red', () => {
    expect(css).toMatch(/\.admin-shell\.gl \.audit-hero \{[^}]*rgba\(11,18,32/)
  })
})

// Round B (owner, 3 Dec 2026: "ทำรอบ B ต่อเลยครับ"): the Command Center, Trust & Integrity, Moderation,
// Venue Photos and Hall of Fame move from inline colours to the shared .ag- classes.
describe('admin glass round B', () => {
  const pages = [
    'app/admin/operations/page.tsx', 'app/admin/trust/page.tsx', 'app/admin/moderation/page.tsx',
    'app/admin/moderation/HighlightModerationList.tsx', 'app/admin/venue-photos/page.tsx',
    'app/admin/venue-photos/VenuePhotoModerationList.tsx', 'app/admin/hall/page.tsx', 'app/admin/hall/HallAwardForm.tsx',
  ]
  it.each(pages)('%s carries no colours inline and none of the old red or gold', file => {
    const source = read(file)
    expect(source).not.toMatch(/#cc0001|#c91c24|#f5c518/i)
    expect(source).not.toMatch(/style=\{\{[^}]*(color|background|border)/)
    expect(source).toContain('className="ag-')
  })
  it('opens each page on the shared glass page', () => {
    for (const file of pages.filter(file => file.endsWith('page.tsx'))) expect(read(file)).toContain('className="ag-page')
  })
  it('keeps the queue count in its tone: the title rule does not reach the count (review, 3 Dec 2026)', () => {
    const css = read('app/admin/admin-glass.css')
    expect(css).toContain('.admin-shell.gl .ag-queue > span b {')
    expect(css).not.toMatch(/\.ag-queue b \{/)
  })
  it('names the tones with the ag- prefix, so no later page picks them up by accident', () => {
    expect(read('app/admin/admin-glass.css')).not.toMatch(/\.admin-shell\.gl \.is-(green|amber|red|navy) /)
  })
  it('shows a failed venue photo action as an error, not in the success green', () => {
    expect(read('app/admin/venue-photos/VenuePhotoModerationList.tsx')).toContain("feedback.ok ? 'is-ok' : 'is-error'")
  })
  it('stacks the two columns on a phone', () => {
    const css = read('app/admin/admin-glass.css')
    expect(css).toMatch(/@media \(max-width: 840px\) \{[^@]*\.admin-shell\.gl \.ag-cols \{ grid-template-columns: 1fr; \}/)
  })
})

// Round C (owner, 3 Dec 2026: "ทำรอบ C ต่อเลยครับ"): Athletes & Ranking, Ranking Setup, Infrastructure and
// the edit and delete player controls. With it, no admin page keeps the old red.
describe('admin glass round C', () => {
  const files = ['app/admin/page.tsx', 'app/admin/create/page.tsx', 'app/admin/infrastructure/page.tsx', 'app/admin/EditPlayerButton.tsx', 'app/admin/DeletePlayerButton.tsx']
  it.each(files)('%s carries no colours inline and none of the old red or gold', file => {
    const source = read(file)
    expect(source).not.toMatch(/#cc0001|#a40000|#f5c518|font-oswald/i)
    expect(source).not.toMatch(/style=\{\{/)
    expect(source).toContain('className="ag-')
  })
  it('opens the edit sheet above the admin menu bar on a phone, as a labelled dialog', () => {
    const css = read('app/admin/admin-glass.css')
    const sheet = Number(css.match(/\.ag-sheet-backdrop \{[^}]*z-index: (\d+)/)?.[1])
    const menu = Number(read('app/admin/admin.css').match(/\.admin-nav \{[^}]*position:fixed;[^}]*z-index:(\d+)/)?.[1])
    expect(menu).toBeGreaterThan(0)
    expect(sheet).toBeGreaterThan(menu)
    const edit = read('app/admin/EditPlayerButton.tsx')
    expect(edit).toContain('role="dialog" aria-modal="true" aria-labelledby={titleId}')
    expect(edit).toContain('aria-label="ปิด"')
  })
  it('drops the Infrastructure page’s own bottom bar, which sat on the admin menu bar', () => {
    expect(read('app/admin/infrastructure/page.tsx')).not.toMatch(/position: ?["']fixed/)
  })
  it('leaves no admin page with the old red', () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => { const path = `${dir}/${name}`; return statSync(path).isDirectory() ? walk(path) : [path] })
    for (const file of walk('app/admin').filter(path => /\.(tsx|css)$/.test(path) && !path.endsWith('admin.css'))) expect(read(file), file).not.toMatch(/#cc0001/i)
  })
})

describe('admin glass round C review fixes (3 Dec 2026)', () => {
  it('keeps focus inside the edit sheet and gives it back to the button that opened it', () => {
    const edit = read('app/admin/EditPlayerButton.tsx')
    expect(edit).toContain("document.body.style.overflow = 'hidden'")
    expect(edit).toContain('opener?.focus()')
    expect(edit).toMatch(/event\.key !== 'Tab'/)
  })
  it('keeps the "and N more" line a row of its table', () => {
    expect(read('app/admin/infrastructure/page.tsx')).not.toMatch(/<span className="ag-more-rows">/)
  })
  it('reads the season from lib/season.ts, not a literal', () => {
    expect(read('app/admin/page.tsx')).not.toContain('Season 2026')
  })
})
