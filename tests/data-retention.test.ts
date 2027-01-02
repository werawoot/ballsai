import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// What we no longer need is deleted by itself (sql/139, owner 2 Jan 2027). The database decides what and when
// (sql/checks/139-sandbox-test.mjs); here is what the slip route says afterwards, and what the files must never do.
const state = vi.hoisted(() => ({ ended: null as string | null, sent: '2026-12-01T00:00:00', error: null as null | { message: string; status?: number; statusCode?: string }, logged: 0 }))
vi.mock('@/lib/monitoring', () => ({ logServerError: () => { state.logged += 1 }, logServerEvent: () => {} }))
vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'coach-1' } } }) },
    storage: { from: () => ({ createSignedUrl: async () => state.error ? { data: null, error: state.error } : { data: { signedUrl: 'https://files.example/slip' }, error: null } }) },
    from: (table: string) => {
      const chain = { select: () => chain, eq: () => chain, single: async () => ({ error: null, data: table === 'profiles' ? { role: 'user' }
        : { id: 'p-1', user_id: 'coach-1', slip_url: 'coach-1_team_1.jpg', created_at: state.sent, tournaments: { organizer_id: 'o-1', start_date: null, end_date: state.ended } } }) }
      return chain
    },
  }),
}))
import { GET } from '@/app/api/payments/[paymentId]/slip/route'

const open = () => GET(new Request('http://localhost/api/payments/p-1/slip'), { params: Promise.resolve({ paymentId: 'p-1' }) })
const missing = { message: 'Object not found', status: 400, statusCode: '404' }

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-02T05:00:00Z'), toFake: ['Date'] })
  Object.assign(state, { ended: '2026-01-02', sent: '2025-12-01T00:00:00', error: missing, logged: 0 })
  return () => { vi.useRealTimers() }
})

describe('GET /api/payments/[paymentId]/slip after the year is over', () => {
  it('says the file was deleted, and that it was meant to be', async () => {
    const response = await open()
    expect(response.status).toBe(410)
    expect(await response.json()).toMatchObject({ code: 'slipDeleted', error: th.apiErrors.slipDeleted })
    expect(en.apiErrors.slipDeleted).toBeTruthy()
  })

  it('a competition without dates counts from the day the slip was sent', async () => {
    state.ended = null
    expect((await open()).status).toBe(410)
    state.sent = '2026-06-01T00:00:00'
    expect((await open()).status).toBe(500)
  })

  it('a slip sent after the competition counts from the day it was sent', async () => {
    Object.assign(state, { ended: '2025-12-01', sent: '2026-10-01T00:00:00' })
    expect((await open()).status).toBe(500)
    expect(state.logged).toBe(1)
  })

  it('a file that is missing before its year is over is a fault, and is logged', async () => {
    state.ended = '2026-01-03'
    expect((await open()).status).toBe(500)
    expect(state.logged).toBe(1)
  })

  it('another failure is not called a deletion, and a file still there opens', async () => {
    state.error = { message: 'timeout', status: 504 }
    expect((await open()).status).toBe(500)
    state.error = null
    expect((await open()).headers.get('location')).toBe('https://files.example/slip')
  })
})

describe('sql/139', () => {
  const sql = readFileSync('sql/139-data-retention-v1.sql', 'utf8')
  const code = sql.replace(/--[^\n]*/g, '')

  it('starts nothing by itself: the clock is a file of its own', () => {
    expect(code).not.toMatch(/cron\.schedule/)
    expect(code).not.toMatch(/^\s*(select|perform) public\.run_data_retention/m)
    expect(readFileSync('sql/139-data-retention-schedule.sql', 'utf8')).toMatch(/if not exists \(select 1 from public\.retention_storage\) then raise exception/)
  })

  it('opens one question to the public key, and no function to the app', () => {
    expect([...code.matchAll(/^grant [^;]*;/gm)].map(match => match[0])).toEqual(['grant execute on function public.retention_file_due(text, text) to anon;'])
  })

  it('lets that key delete only what is on the list, only as the Storage API\'s delete', () => {
    const policies = [...code.matchAll(/create policy [^;]*;/g)].map(match => match[0])
    expect(policies).toHaveLength(2)
    for (const policy of policies) {
      expect(policy).toContain(`storage.allow_any_operation(array['object.delete_many']) and public.retention_file_due(bucket_id, name)`)
      expect(policy).toMatch(/ to anon\n/)
    }
  })

  it('holds no key and no project address', () => {
    for (const name of ['v1', 'schedule', 'precheck', 'postcheck', 'down']) {
      expect(readFileSync(`sql/139-data-retention-${name}.sql`, 'utf8')).not.toMatch(/eyJ[\w-]{10}|sb_(publishable|secret)_\w|https:\/\/(vorpnkedpscsqhnrssrl|hivedzrwrrcnjrlirhtv)/)
    }
  })
})
