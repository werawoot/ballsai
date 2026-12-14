import { it, expect } from 'vitest'
import { calendar } from '@/lib/training/plan'

it('keeps rest days and distinct training dates across a month boundary', () => {
  const entry = {enrollment_id:'a',session_date:'2026-12-30'}
  const days = calendar('2026-12-31',[{id:'a',program_id:'u14-prevention-01',start_date:'2026-12-28',weekdays:[0,2,4],status:'active'}],[entry,entry])
  expect(days).toHaveLength(30)
  expect(days.slice(0,5).map(d=>d.state)).toEqual(['missed','rest','done','rest','planned'])
  expect(days[4].date).toBe('2027-01-01')
})
