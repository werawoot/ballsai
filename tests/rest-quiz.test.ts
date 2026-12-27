import { describe, expect, it } from 'vitest'
import { TRAINING_PROGRAMS, drillMotion, getProgram, sessionDrills } from '@/lib/training/content'
import { keepAnswer, readAnswer, restQuestion } from '@/lib/training/rest-quiz'

const day = (n: number) => new Date(Date.UTC(2026, 11, 26) + n * 864e5).toISOString().slice(0, 10)
const solo = TRAINING_PROGRAMS.filter(program => sessionDrills(program).length >= 3)

describe('the question of a rest day (owner, 26 Dec 2026)', () => {
  it('has three different drills of the programme, the asked one among them, on every day of a year', () => {
    for (const program of solo) for (let n = 0; n < 366; n++) {
      const question = restQuestion(program, day(n))!
      const ids = question.choices.map(drill => drill.id)
      expect(new Set(ids).size, `${program.id} ${day(n)}`).toBe(3)
      expect(ids).toContain(question.drill.id)
      for (const drill of question.choices) expect(sessionDrills(program)).toContain(drill)
    }
  })

  it('asks another drill the next day, comes to all of them, and puts the answer in every place', () => {
    for (const program of solo) {
      const asked = Array.from({ length: 60 }, (_, n) => restQuestion(program, day(n))!)
      asked.slice(1).forEach((question, i) => expect(question.drill.id).not.toBe(asked[i].drill.id))
      expect(new Set(asked.map(question => question.drill.id)).size).toBe(sessionDrills(program).length)
      expect(new Set(asked.map(question => question.choices.indexOf(question.drill))).size).toBe(3)
    }
  })

  it('asks by picture only for a drill that moves, and by words the next time round', () => {
    for (const program of solo) for (let n = 0; n < 60; n++) {
      const question = restQuestion(program, day(n))!
      if (question.asks === 'picture') expect(drillMotion(question.drill.id)).not.toBeNull()
    }
    const ball = getProgram('u10-ball-mastery-01')!, round = sessionDrills(ball).length
    expect(restQuestion(ball, day(0))!.asks).not.toBe(restQuestion(ball, day(round))!.asks)
  })

  it('has none for a programme with fewer than three drills to do alone', () => {
    expect(restQuestion({ ...solo[0], drills: solo[0].drills.slice(0, 2) }, day(0))).toBeNull()
  })
})

describe('the answer stays on the device', () => {
  const store = () => { const kept = new Map<string, string>(); return () => ({ getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) } }) }

  it('is found again by the same person on the same day, and by nobody else', () => {
    const open = store()
    keepAnswer(open, 'me', day(0), 'b1', 'b2')
    expect(readAnswer(open, 'me', day(0), 'b1')).toBe('b2')
    expect(readAnswer(open, 'sister', day(0), 'b1')).toBeNull()
    expect(readAnswer(open, 'me', day(1), 'b1')).toBeNull()
    expect(readAnswer(open, 'me', day(0), 'b3')).toBeNull()
  })

  it('never breaks the page where storage is refused or damaged', () => {
    const refused = () => { throw new Error('denied') }
    expect(() => keepAnswer(refused, 'me', day(0), 'b1', 'b2')).not.toThrow()
    expect(readAnswer(refused, 'me', day(0), 'b1')).toBeNull()
    expect(readAnswer(() => ({ getItem: () => '{', setItem: () => {} }), 'me', day(0), 'b1')).toBeNull()
  })
})
