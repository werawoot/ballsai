import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const dir = new URL('../sql/', import.meta.url)
const newer = readdirSync(dir).filter(name => Number(/^(\d+)-.*\.sql$/.exec(name)?.[1] ?? 0) >= 132)
// A policy's own words, comments off, that ask who is asking without wrapping it.
const asksPerRow = (sql: string) => (sql.replace(/--.*$/gm, '').match(/\b(create|alter)\s+policy\b[^;]*;/gi) ?? [])
  .filter(policy => /(?<!select\s+)(?<!select\s+public\.)(?<!select\s+[\w.]+\()(auth\.uid|is_admin|is_organizer)\(\)/i.test(policy))

// T81, sql/131: a policy that says is_admin() as it is asks for every row it looks at (260 ms over 40,000 teams, 14 ms
// wrapped). The files up to 131 stay as they are; a later one must not bring it back.
it('a new policy asks who is asking once: (select auth.uid()), (select public.is_admin())', () => {
  expect(asksPerRow('create policy a on t using (id = auth.uid() or public.is_admin());')).toHaveLength(1)
  expect(asksPerRow('create policy a on t using (id = (select auth.uid()) or (select public.is_admin()));')).toHaveLength(0)
  expect(asksPerRow('create policy a on t using ((select public.public_athlete_age(auth.uid())) >= 18);')).toHaveLength(0)
  for (const name of newer) expect(asksPerRow(readFileSync(new URL(name, dir), 'utf8')), name).toEqual([])
})
