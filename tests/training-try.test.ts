import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sessionDrills } from '@/lib/training/content'
import { TRAINING_GOALS } from '@/lib/training/goals'
import { startRun, tickRun, skipRun, tryClock, tryProgram } from '@/lib/training/try'

// The first session without an account (owner, 3 Dec 2026: "ลองเซสชันแรกได้เลย"): two
// answers pick a programme, the timer runs the drills one after another, and nothing is
// sent anywhere until the person signs up.

describe('the programme a first try runs', () => {
  it('follows the goal inside the age band', () => {
    expect(tryProgram('u10_u13', 'ball_control').id).toBe('u10-ball-mastery-01')
    expect(tryProgram('u10_u13', 'strength').id).toBe('u10-foundation-01')
    expect(tryProgram('u14_u17', 'speed').id).toBe('u14-game-skills-01')
    expect(tryProgram('u14_u17', 'strength').id).toBe('u14-prevention-01')
  })

  it('is always a solo programme anyone in the band may start, for every answer', () => {
    for (const band of ['u10_u13', 'u14_u17'] as const) for (const goal of [...TRAINING_GOALS, null]) {
      const program = tryProgram(band, goal)
      expect(program.band).toBe(band)
      expect(program.access).toBe('solo')
      expect(program.minAge).toBeUndefined()
      expect(sessionDrills(program).length).toBeGreaterThan(0)
    }
  })
})

describe('the guided timer', () => {
  const drills = [{ seconds: 3 }, { seconds: 2 }]

  it('counts the drill down, then moves to the next one by itself', () => {
    let run = startRun(drills)
    expect(run).toEqual({ index: 0, left: 3, elapsed: 0, completed: 0, finished: false })
    run = tickRun(tickRun(run, drills), drills)
    expect(run).toMatchObject({ index: 0, left: 1, elapsed: 2 })
    run = tickRun(run, drills)
    expect(run).toMatchObject({ index: 1, left: 2, elapsed: 3, completed: 1, finished: false })
  })

  it('finishes after the last drill and then stays finished', () => {
    let run = startRun(drills)
    for (let step = 0; step < 5; step += 1) run = tickRun(run, drills)
    expect(run).toMatchObject({ index: 1, left: 0, elapsed: 5, completed: 2, finished: true })
    expect(tickRun(run, drills)).toEqual(run)
  })

  it('skips to the next drill without counting the skipped time or the drill', () => {
    const run = skipRun(startRun(drills), drills)
    expect(run).toMatchObject({ index: 1, left: 2, elapsed: 0, completed: 0, finished: false })
    expect(skipRun(run, drills)).toMatchObject({ completed: 0, finished: true })
  })

  it('reports the time actually trained, never rounded up', () => {
    expect(tryClock(0)).toBe('0:00')
    expect(tryClock(20)).toBe('0:20')
    expect(tryClock(61)).toBe('1:01')
    expect(tryClock(310)).toBe('5:10')
  })
})

describe('the try page', () => {
  const page = readFileSync('app/training/try/page.tsx', 'utf8')
  const flow = readFileSync('app/training/try/TryFlow.tsx', 'utf8')

  // Since 23 Dec 2026 the "sign up" tap keeps the result on the device (tests/first-try-save.test.ts).
  it('needs no account and sends nothing', () => {
    expect(page).not.toMatch(/redirect\(/)
    expect(page).not.toMatch(/auth\.getUser/)
    expect(flow).not.toMatch(/createClient|supabase|fetch\(|localStorage/)
  })

  // Owner, 11 Dec 2026 (ADR-017 decision 13): two answers, then the plan and one start button.
  it('goes from the two answers to a ready screen and the timer, with no pain question', () => {
    expect(flow).toMatch(/setStage\('ready'\)/)
    expect(flow).not.toMatch(/'gate'|'pain'/)
  })

  it('sends a finished guest to sign in with the programme to start next', () => {
    expect(flow).toMatch(/\/login\?next=/)
  })

  it('is in the light glass design', () => {
    expect(page).toMatch(/glass\.css/)
    expect(page).toMatch(/className="[^"]*\bgl\b/)
  })
})

describe('the home page is the training app', () => {
  const home = readFileSync('app/page.tsx', 'utf8')
  const th = JSON.parse(readFileSync('messages/th.json', 'utf8')).homePage

  // Owner, 9 Dec 2026: opening DOENSAI must read as a training app; competing is one way out.
  it('leads with the first session, no sign-up, and keeps competition to /compete', () => {
    const hero = home.slice(home.indexOf('hn-hero'), home.indexOf('hn-body'))
    expect(hero).toMatch(/href="\/training\/try"/)
    expect(hero).not.toMatch(/\/tournaments|\/ranking|\/athletes/)
    expect(th.startNote).toMatch(/ไม่ต้องสมัคร/)
    expect(home).toMatch(/href="\/compete"/)
    expect(home).not.toMatch(/getPublicOpenTournaments|getPublicRankings/)
  })

  // Owner, 9 Dec 2026: the AI coach will be a paid add-on and is not built; the page says so.
  it('names the AI coach only as a coming add-on', () => {
    expect(th.aiBadge).toMatch(/แพ็กเกจเสริม/)
    expect(th.aiBadge).toMatch(/เร็ว ๆ นี้/)
    expect(th.aiNote).toMatch(/ยังไม่เปิดให้ใช้/)
  })

  it('labels the phone screen a sample', () => {
    expect(home).toMatch(/hn-phone-sample">\{t\('phoneSample'\)\}/)
    expect(th.phoneSample).toBe('ตัวอย่าง')
  })
})

// Owner, 9 Dec 2026 (every age) and 12 Dec 2026 (the age screen said "U10–U13" twice): four plain
// answers, each saying which programme it gets; under 10 and 18+ use the bands that exist.
describe('the age question of the first try', () => {
  const page = readFileSync('app/training/try/page.tsx', 'utf8')
  const th = JSON.parse(readFileSync('messages/th.json', 'utf8')).training.try

  it('offers under 10, 10–13, 14–17 and 18+, mapped to the two bands', () => {
    expect(page).toMatch(/key: 'under10', band: 'u10_u13'/)
    expect(page).toMatch(/key: 'from10', band: 'u10_u13'/)
    expect(page).toMatch(/key: 'from14', band: 'u14_u17'/)
    expect(page).toMatch(/key: 'adult', band: 'u14_u17'/)
    expect(Object.values(th.ageChoice)).toEqual(['ต่ำกว่า 10 ปี', '10–13 ปี', '14–17 ปี', '18 ปีขึ้นไป'])
  })

  it('says plainly when an age trains on another band, and never shows the band code twice', () => {
    expect(th.ageNote.under10).toMatch(/ผู้ใหญ่/)
    expect(th.ageNote.adult).toMatch(/ยังไม่มีโปรแกรมผู้ใหญ่/)
    expect(readFileSync('app/training/try/TryFlow.tsx', 'utf8')).not.toMatch(/ty-choice-num" aria-hidden="true">\{item\.label\}/)
  })
})
