import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Owner, 31 Dec 2026: every page that was still on the old dark/red or cream look moves to the
// light glass design (ADR-014). A page takes it through components/GlassPage.tsx, or opts in on
// its own root with `gl`. This holds for a page added later too.
const files = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? files(path) : [path]
})
const read = (path: string) => readFileSync(path, 'utf8')
// The admin area opts in once, in its layout.
const pages = files('app').filter(path => path.endsWith('/page.tsx') && !path.startsWith('app/admin/'))

describe('the light glass design on every page', () => {
  it.each(pages.map(path => [path]))('%s', path => {
    const source = read(path)
    // A page with no root of its own only sends the reader on, or its client component opts in.
    if (!/<main|<GlassPage|<NotOrganizer/.test(source)) return
    // Every root the page can return, not only one of them.
    const roots = source.match(/<main\b[^>]*>/g) ?? []
    expect(roots.filter(root => !/\bgl\b/.test(root)), `${path} is not on the glass design`).toEqual([])
  })

  it('leaves nothing of the old dark theme behind', () => {
    const left = ['app', 'components'].flatMap(files).filter(path => /\.(tsx|css)$/.test(path) && /\.ui-matchday|className="[^"]*ui-matchday/.test(read(path)))
    expect(left).toEqual([])
  })
})
