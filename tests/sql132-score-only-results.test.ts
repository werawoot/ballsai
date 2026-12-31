import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (name: string) => readFileSync(new URL(`../sql/132-score-only-results-${name}.sql`, import.meta.url), 'utf8')
const code = (name: string) => read(name).split('\n').filter(line => !line.trimStart().startsWith('--')).join('\n')
const raw = read('v1')
const migration = code('v1').replace(/\s+/g, ' ')
// A function's text as Postgres keeps it (prosrc).
const bodyOf = (name: string) => raw.slice(raw.indexOf(`create or replace function public.${name}(`)).match(/as \$\$([\s\S]*?)\$\$;/)![1]
const fingerprint = (name: string) => createHash('md5').update(bodyOf(name)).digest('hex').slice(0, 8)

// ADR-018 part 1. Run on Postgres 16 before commit with sql/checks/132-sandbox-test.mjs: 61 checks passed. Twelve people confirming the same match at the same moment gave one result and eleven questions;
// the same checks fail without the lock. These checks keep the file from drifting.
describe('SQL132 score-only results', () => {
  it('decides about a repeat while it holds the tournament, and never about a retry of the same request', () => {
    const body = bodyOf('record_match_result').replace(/\s+/g, ' ')
    const role = body.indexOf("raise exception 'FORBIDDEN'")
    const lock = body.indexOf('perform 1 from public.tournaments where id = p_tournament_id for update;')
    const retry = body.indexOf('if not exists (select 1 from public.match_result_submissions where request_id = p_request_id) then')
    const look = body.indexOf("status = 'confirmed' and created_at > now() - interval '3 hours'")
    expect(role).toBeGreaterThan(-1)
    expect(lock).toBeGreaterThan(role)
    expect(retry).toBeGreaterThan(lock)
    expect(look).toBeGreaterThan(retry)
    expect(body).toContain('if v_repeat is distinct from p_seen_result_id and v_repeat is not null then')
    expect(body).toContain('return public.record_match_result_first_rank(')
  })

  it('refuses an account without a role and a tournament without an organizer in both functions', () => {
    for (const name of ['record_match_result', 'record_match_result_safely']) {
      expect(bodyOf(name)).toMatch(/coalesce\(v_role, ''\) not in \('organizer', 'admin'\) or \(v_role <> 'admin' and \w+ is distinct from \w+\)/)
    }
  })

  it('takes an empty list, only confirmed teams, and no more named goals than the score', () => {
    const body = bodyOf('record_match_result_safely')
    expect(body).not.toContain('jsonb_array_length')
    expect(body).toContain("tournament_id = p_tournament_id and status = 'confirmed'")
    expect(body).toContain("raise exception 'GOALS_OVER_SCORE'")
    expect(body).toContain('on conflict (player_rank_id, sport, season) do nothing')
  })

  it('leaves results and ratings to the functions', () => {
    expect(migration).toContain('revoke insert, update, delete, truncate on public.match_results, public.match_player_performances, public.player_ratings, public.rating_events from public, anon, authenticated;')
    expect(migration.match(/drop policy if exists/g)).toHaveLength(4)
    expect(migration).not.toMatch(/create policy/i)
    expect(migration).toMatch(/revoke all on function public\.record_match_result\([^)]*\) from public, anon, authenticated, service_role;/)
  })

  it('leaves one way in: the functions under it are closed, and the rollback opens two of them again', () => {
    for (const name of ['record_match_result_first_rank', 'record_match_result_once', 'record_match_result_safely']) {
      expect(migration).toMatch(new RegExp(`revoke all on function public\\.${name}\\([^)]*\\) from public, anon, authenticated;`))
    }
    expect(code('down').match(/^grant execute on function public\.record_match_result_(once|first_rank)\(.*\) to authenticated;$/gm)).toHaveLength(2)
  })

  it('does not tell a coach that ratings changed', () => {
    expect(bodyOf('notify_match_result_created')).toContain('คะแนนฝีมือเปลี่ยนเฉพาะนักกีฬาที่ผู้จัดใส่ชื่อในนัดนี้')
    expect(bodyOf('notify_match_result_created')).not.toContain('อัปเดตแล้ว')
    expect(bodyOf('notify_match_result_voided')).toContain('คะแนนฝีมือของนักกีฬาที่มีชื่อในผลนี้กลับเป็นค่าก่อนแข่ง')
  })

  it('knows its own text when it runs again, and the postcheck expects that text', () => {
    expect(raw).toContain(`'58e1369e', '${fingerprint('record_match_result_safely')}')`)
    expect(raw).toContain(`'566772af', '${fingerprint('notify_match_result_created')}')`)
    expect(raw).toContain(`'f4c7d056', '${fingerprint('notify_match_result_voided')}')`)
    for (const name of ['record_match_result', 'record_match_result_safely', 'notify_match_result_created', 'notify_match_result_voided']) expect(read('postcheck')).toContain(fingerprint(name))
  })

  it.each(['precheck', 'postcheck'])('the %s only reads, and survives copy and paste', name => {
    expect(code(name)).toMatch(/\bselect\b/i)
    expect(code(name)).not.toMatch(/^\s*(insert|update|delete|alter|drop|create|grant|revoke|truncate|do)\b/im)
    expect(read(name)).not.toMatch(/[\\*]/)
  })

  it('the rollback takes away the new function and gives no write right back', () => {
    expect(code('down')).toContain('drop function if exists public.record_match_result(uuid, uuid, uuid, uuid, integer, integer, jsonb, text, text, uuid);')
    expect(code('down')).not.toMatch(/grant (insert|update|delete|all)|create policy/i)
  })
})
