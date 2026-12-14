import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'
import { fetchMyTraining } from '@/lib/training/data'

it('reuses profile enrollments and reads measured seconds beyond the first page', async () => {
  const row = { enrollment_id: 'e', session_date: '2026-01-01' }
  const range = vi.fn().mockResolvedValueOnce({ data: Array(1000).fill(row) })
    .mockResolvedValueOnce({ data: [{ ...row, session_date: '2026-02-01', seconds_trained: 0 }] })
  const chain = () => builder
  const builder = { select: chain, eq: chain, in: chain, gte: chain, order: chain, range }
  const from = vi.fn(chain)
  const known = { available: true, enrollments: [{ id: 'e', program_id: 'a', weekdays: [4], start_date: '2026-01-01', status: 'active' }], checkins: {} }
  const result = await fetchMyTraining({ from } as unknown as SupabaseClient, 'user', known)
  expect(from.mock.calls).toEqual([['training_checkins'], ['training_checkins']])
  expect(range.mock.calls).toEqual([[0, 999], [1000, 1999]])
  expect(result.checkins.e).toHaveLength(1001)
  expect(result.seconds?.e['2026-02-01']).toBe(0)
})
