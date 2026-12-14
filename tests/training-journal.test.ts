import { expect, it } from 'vitest'
import { progressView } from '@/lib/training/progress'
import { wrappedSummary } from '@/lib/training/wrapped'
import { trainingToday } from '@/lib/training/today'
import { todaySummary } from '@/lib/training/today-page'
import { totalMinutes } from '@/lib/athlete-home'

const today = '2026-12-14'
const enrollments = [{id:'a',program_id:'u14-prevention-01',weekdays:[0],start_date:today,status:'active'}]
it('uses recorded seconds even at zero, without counting duplicate sessions', () => {
  for (const seconds of [0,300]) {
    const row = { enrollment_id:'a',session_date:today,seconds_trained:seconds }
    const input = { today,enrollments,checkins:[row,row] }
    expect(progressView(input).minutes).toBe(seconds/60)
    expect(wrappedSummary({...input,period:'week',runs:[]}).minutes).toBe(seconds/60)
    const view = trainingToday({available:true,enrollments,checkins:{a:[today]},seconds:{a:{[today]:seconds}}},today)
    expect(totalMinutes(view)).toBe(seconds/60)
    expect(todaySummary(view,1).week?.minutes).toBe(seconds/60)
  }
})

it('rounds after adding seconds and preserves estimates for old sessions', () => {
  const checkins = [29, 29, null].map((seconds_trained, i) => ({
    enrollment_id: 'a', session_date: '2026-12-' + (12 + i), seconds_trained,
  }))
  const input = { today, enrollments, checkins }
  expect(progressView(input).minutes).toBe(21)
  expect(wrappedSummary({ ...input, period: 'month', runs: [] }).minutes).toBe(21)
})
