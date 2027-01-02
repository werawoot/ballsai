import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Who reads and who uploads a slip is the database's rule (sql/142), tried on Postgres in sql/checks/142-sandbox-test.mjs.
// Here is what ties the file to the payment page: the name it gives a slip, and what it takes.
const code = readFileSync('sql/142-slip-names-v1.sql', 'utf8').replace(/--[^\n]*/g, '')
const route = readFileSync('app/api/teams/[teamId]/payment/route.ts', 'utf8')

describe('sql/142', () => {
  it('reads the payer and the team out of the name the page gives', () => {
    expect(route).toContain('`${user.id}_${typedTeam.id}_${Date.now()}.${ending}`')
    expect(code).toContain("split_part(name, '_', 1) = (select auth.uid())::text")
    expect(code).toContain("t.id::text = split_part(storage.objects.name, '_', 2)")
  })

  it('takes a slip for a team in the state the page takes it in', () => {
    expect(route).toContain("typedTeam.status !== 'pending'")
    expect(code).toContain("t.status = 'pending'")
  })

  it('takes the same kinds and size as the page', () => {
    const kinds = [...route.match(/SLIP_ENDINGS[^{]*\{([^}]+)\}/)![1].matchAll(/'([^']+)': '([^']+)'/g)]
    expect(code).toContain(`allowed_mime_types = array[${kinds.map(kind => `'${kind[1]}'`).join(', ')}]`)
    expect(code).toContain(`[0-9]{13}[.](${kinds.map(kind => kind[2]).join('|')})$`)
    expect(route).toContain('MAX_SLIP_SIZE_BYTES = 5 * 1024 * 1024')
    expect(code).toContain(`file_size_limit = ${5 * 1024 * 1024}`)
  })

  it('leaves no rule on the bucket open to somebody signed out', () => {
    const rules = code.match(/create policy[\s\S]*?;/g)!
    expect(rules).toHaveLength(2)
    for (const rule of rules) expect(rule).toMatch(/\nfor (select|insert) to authenticated\n/)
  })
})
