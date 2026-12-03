import { readFileSync } from 'node:fs'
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
