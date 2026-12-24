import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SELF_START_AGE, gateRefusal, needsGuardian, startGate } from '@/lib/training/age-gate'

const today = '2026-12-24'

describe('who may start training alone (ADR-017 decisions 7 and 8)', () => {
  it('turns on the eleventh birthday', () => {
    expect(needsGuardian('2015-12-24', today)).toBe(false)
    expect(needsGuardian('2015-12-25', today)).toBe(true)
    // 29 February: eleven years later there is none, so it is 1 March.
    expect(needsGuardian('2016-02-29', '2027-02-28')).toBe(true)
    expect(needsGuardian('2016-02-29', '2027-03-01')).toBe(false)
  })

  it('asks the birth date first, waits for a guardian under 11, and is open otherwise', () => {
    expect(startGate({ birthDate: null, guardianAccepted: true, today })).toBe('askBirthDate')
    expect(startGate({ birthDate: '2018-01-01', guardianAccepted: false, today })).toBe('waitGuardian')
    expect(startGate({ birthDate: '2018-01-01', guardianAccepted: true, today })).toBe('open')
    expect(startGate({ birthDate: '1990-01-01', guardianAccepted: false, today })).toBe('open')
  })

  it('names the two refusals of the database, and nothing else', () => {
    expect(gateRefusal({ message: 'TRAINING_GUARDIAN_REQUIRED' })).toBe('guardian')
    expect(gateRefusal({ message: 'TRAINING_BIRTH_DATE_REQUIRED' })).toBe('birthDate')
    expect(gateRefusal({ message: 'TRAINING_ACTIVE_LIMIT' })).toBeNull()
    expect(gateRefusal(null)).toBeNull()
  })
})

describe('SQL127', () => {
  const sql = readFileSync('sql/127-training-guardian-gate-v1.sql', 'utf8')
  const code = sql.replace(/^\s*--.*$/gm, '')

  it('guards every table a child writes training to', () => {
    for (const table of ['training_enrollments', 'training_checkins', 'athlete_training_goals', 'athlete_self_tests', 'run_logs', 'run_goals']) {
      expect(code).toMatch(new RegExp(`create trigger ${table}_guardian_gate before insert[^;]*on public\\.${table}\\s+for each row`))
    }
  })

  it('uses the same age as the page', () => {
    expect(code).toContain(`interval '${SELF_START_AGE} years'`)
  })

  it('speaks only about the caller, takes only an accepted link, and cannot be called', () => {
    expect(code).toMatch(/if v_person is distinct from auth\.uid\(\) then return new; end if;/)
    expect(code).toMatch(/g\.status = 'accepted' and g\.consent_at is not null/)
    expect(code).toMatch(/security definer\s+set search_path = ''/)
    expect(code).toMatch(/revoke all on function public\.training_guardian_gate\(\) from public, anon, authenticated;/)
    expect(code).not.toMatch(/\b(update public|delete from|drop table|alter table)\b/i)
  })
})

describe('SQL128, the same gate for a project without self-tests', () => {
  const read = (name: string) => readFileSync(`sql/${name}`, 'utf8')
  const fn = (sql: string) => sql.match(/create or replace function[\s\S]*?\n\$\$;/)?.[0]
  const sql = read('128-training-guardian-gate-anywhere-v1.sql')

  it('keeps the function of SQL127 word for word', () => {
    expect(fn(sql)).toBeTruthy()
    expect(fn(sql)).toBe(fn(read('127-training-guardian-gate-v1.sql')))
  })

  it('touches the self-tests table only where it exists', () => {
    expect(sql).toMatch(/if to_regclass\('public\.athlete_self_tests'\) is not null then\s+drop trigger[^;]*;\s+create trigger athlete_self_tests_guardian_gate/)
    expect(sql.match(/on public\.athlete_self_tests/g)).toHaveLength(2)
  })
})
