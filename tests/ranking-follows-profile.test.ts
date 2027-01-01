import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// A rank row is shown to the people its athlete profile is shown to, and to nobody else (sql/135).
// The database decides; the app drops its shared copies at once and says what it means in plain words.

const state = vi.hoisted(() => ({ user: null as { id: string } | null, allowed: true, rpcError: null as { message: string } | null, tags: [] as unknown[][] }))
vi.mock('next/cache', () => ({ revalidateTag: (...call: unknown[]) => { state.tags.push(call) } }))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) }, rpc: async () => ({ error: state.rpcError }) }),
}))
vi.mock('@/lib/rate-limit', () => ({
  checkAddressRateLimit: async () => ({ allowed: true }),
  checkUserRateLimit: async () => ({ allowed: state.allowed, retryAfterSeconds: 60 }),
}))

import { DELETE } from '@/app/api/guardian-links/[linkId]/route'
import { POST } from '@/app/api/profile/visibility/route'

const ALL = [['public-ranking', { expire: 0 }], ['public-athletes', { expire: 0 }], ['public-player', { expire: 0 }]]
const post = () => POST(new Request('http://localhost/api/profile/visibility', { method: 'POST' }))
const revoke = () => DELETE(new Request('http://localhost/api/guardian-links/x', { method: 'DELETE' }), { params: Promise.resolve({ linkId: 'x' }) })

beforeEach(() => { state.user = { id: 'me' }; state.allowed = true; state.rpcError = null; state.tags = [] })

describe('the shared copies of public pages', () => {
  it('are dropped when a guardian takes the consent back', async () => {
    expect((await revoke()).status).toBe(200)
    expect(state.tags).toEqual(ALL)
  })

  it('are left alone when that failed, or is asked too often', async () => {
    state.rpcError = { message: 'GUARDIAN_LINK_NOT_FOUND' }
    expect((await revoke()).status).toBe(400)
    state.rpcError = null
    state.allowed = false
    expect((await revoke()).status).toBe(429)
    expect(state.tags).toEqual([])
  })

  it('are dropped on the word of a signed-in athlete, so many times and no more', async () => {
    expect((await post()).status).toBe(200)
    expect(state.tags).toEqual(ALL)
    state.tags = []
    state.user = null
    expect((await post()).status).toBe(401)
    state.user = { id: 'me' }
    state.allowed = false
    expect((await post()).status).toBe(429)
    expect(state.tags).toEqual([])
  })

  it('the form asks for it only when that changed', () => {
    const form = readFileSync('app/profile/EditProfileForm.tsx', 'utf8')
    expect(form).toMatch(/if \(isPublic !== saved\.isPublic\) [^\n]*fetch\('\/api\/profile\/visibility', \{ method: 'POST'/)
  })
})

describe('what people read', () => {
  it('the athlete is told why there is no place, and where that is set', () => {
    const page = readFileSync('app/ranking/page.tsx', 'utf8')
    expect(page).toMatch(/mine && !mine\.place &&[\s\S]{0,120}href="\/profile\/edit#privacy"/)
    for (const text of [th, en]) for (const key of ['hiddenTitle', 'hiddenLink'] as const) expect(text.ranking[key]).toBeTruthy()
  })

  it('the organizer is told a member is missing because their profile is not public, with or without a rank', () => {
    expect(th.matchResults.unrecordable).not.toContain('ยังไม่มี อันดับ')
    expect(th.matchResults.unrecordable).toContain('{count}')
    expect(en.matchResults.unrecordable).not.toContain('no Ranking')
    // Never a dead end: the score goes in without them.
    for (const text of [th.matchResults.unrecordable, th.apiErrors.athleteNotPublic]) expect(text).toContain('บันทึก')
  })
})

describe('SQL135', () => {
  const read = (name: string) => readFileSync(`sql/135-ranking-follows-profile-${name}.sql`, 'utf8')
  const code = read('v1').replace(/^\s*--.*$/gm, '')
  it('follows the profile from both sides, and reads it under a lock', () => {
    expect(code).toMatch(/before insert or update of player_id on public\.player_ranks\s+for each row/)
    expect(code).toMatch(/after insert or update or delete on public\.athlete_profiles\s+for each row/)
    expect(code).toMatch(/p\.user_id = new\.player_id for share;/)
    expect(code).toMatch(/if new\.player_id is not distinct from old\.player_id then return new; end if;/)
  })
  it('shows a visitor only what is public, and asks for the consent time of a guardian', () => {
    expect(code).toMatch(/for select to anon\s+using \(not hidden_by_admin and not profile_private\);/)
    expect(code).toMatch(/g\.status = 'accepted' and g\.consent_at is not null/)
  })
  it('erases nothing, cannot be called, and is undone by its rollback', () => {
    expect(code).not.toMatch(/\b(delete from|drop table|drop column|truncate|insert into)\b/i)
    for (const name of ['player_ranks_follow_profile', 'athlete_profiles_mark_ranks']) {
      expect(code).toContain(`revoke all on function public.${name}() from public, anon, authenticated;`)
      expect(read('down')).toContain(`drop trigger if exists ${name}`)
      expect(read('down')).toContain(`drop function if exists public.${name}()`)
    }
    const before = readFileSync('sql/120-admin-user-control-v1.sql', 'utf8').match(/create policy "player_ranks_select_public"[\s\S]*?using (.*);/)![1]
    expect(read('down')).toContain(`using ${before};`)
  })
  it('has checks that only read, survive a paste, and know these functions', () => {
    for (const name of ['precheck', 'postcheck']) {
      expect(read(name)).not.toMatch(/[\\*]/)
      expect(read(name).replace(/^\s*--.*$/gm, '').replace(/'[^']*'/g, '')).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant|revoke)\b/i)
    }
    for (const [, name, body] of read('v1').matchAll(/function public\.(\w+)\(\)\nreturns trigger[\s\S]*?as \$\$([\s\S]*?)\$\$;/g)) {
      expect(read('postcheck')).toContain(`${name} ${createHash('md5').update(body).digest('hex').slice(0, 8)}`)
    }
  })
  it('the app does not ask for the new column, so it runs before and after the file', () => {
    for (const file of ['lib/public-ranking-page.ts', 'lib/public-player.ts', 'lib/public-athletes.ts', 'lib/public-data.ts', 'app/ranking/page.tsx']) {
      expect(readFileSync(file, 'utf8')).not.toContain('profile_private')
    }
  })
})
