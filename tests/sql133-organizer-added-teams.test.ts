import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (name: string) => readFileSync(new URL(`../sql/133-organizer-added-teams-${name}.sql`, import.meta.url), 'utf8')
const code = (name: string) => read(name).split('\n').filter(line => !line.trimStart().startsWith('--')).join('\n')
const raw = read('v1')
const migration = code('v1').replace(/\s+/g, ' ')
// A function's text as Postgres keeps it (prosrc).
const bodyOf = (name: string) => raw.slice(raw.indexOf(`create or replace function public.${name}(`)).match(/as \$\$([\s\S]*?)\$\$;/)![1]
const fingerprint = (name: string) => createHash('md5').update(bodyOf(name)).digest('hex').slice(0, 8)
const FUNCTIONS = ['save_added_team', 'remove_added_team', 'keep_as_my_team']

// ADR-018 part 2. Run on Postgres 16 before commit with sql/checks/133-sandbox-test.mjs: 62 checks passed, and
// three of them, people adding at the same moment, fail without the lock. These checks keep the file from drifting.
describe('SQL133 teams the organizer adds by name', () => {
  it('decides who may, the name and the places while it holds the tournament', () => {
    const body = bodyOf('save_added_team').replace(/\s+/g, ' ')
    const steps = ['from public.tournaments where id = p_tournament_id for update;', "'NOT_ALLOWED'", "'TEAM_NAME_TAKEN'", "'TOURNAMENT_FULL'", 'insert into public.teams'].map(part => body.indexOf(part))
    expect(steps).not.toContain(-1)
    expect(steps).toEqual([...steps].sort((a, b) => a - b))
  })

  it('a team without a coach is an entry and never a draft', () => {
    expect(migration).toContain("check (created_by is not null or (kind = 'entry' and status <> 'draft'))")
  })

  it('takes out only a team that no result and no fixture names', () => {
    expect(bodyOf('remove_added_team')).toContain("'TEAM_HAS_RESULTS'")
    expect(bodyOf('remove_added_team')).toContain("'TEAM_IN_DRAW'")
    expect(bodyOf('keep_as_my_team')).toContain('is distinct from')
  })

  it('a page changes a team\'s status only, and both functions are for signed-in people', () => {
    expect(migration).toContain('revoke update on public.teams from public, anon, authenticated; grant update (status) on public.teams to authenticated;')
    for (const call of ['save_added_team(uuid, uuid, text)', 'remove_added_team(uuid)']) {
      expect(migration).toContain(`grant execute on function public.${call} to authenticated;`)
      expect(migration).toMatch(new RegExp(`revoke all on function public\\.${call.replace(/[()]/g, '\\$&')} from public, anon`))
    }
  })

  it('knows its own text when it runs again, and the postcheck expects that text', () => {
    for (const name of FUNCTIONS) {
      expect(bodyOf(name).length).toBeGreaterThan(100)
      expect(read('postcheck')).toContain(fingerprint(name))
    }
    expect(raw).toContain(`'${fingerprint('keep_as_my_team')}'`)
  })

  it.each(['precheck', 'postcheck'])('the %s only reads, and survives copy and paste', name => {
    expect(code(name)).toMatch(/\bselect\b/i)
    expect(code(name)).not.toMatch(/^\s*(insert|update|delete|alter|drop|create|grant|revoke|truncate|do)\b/im)
    expect(read(name)).not.toMatch(/[\\*]/)
  })

  it('the rollback takes the two functions away and keeps the teams', () => {
    expect(code('down').match(/^drop function if exists/gm)).toHaveLength(2)
    expect(code('down')).not.toMatch(/delete from|created_by set not null|grant/i)
  })
})
