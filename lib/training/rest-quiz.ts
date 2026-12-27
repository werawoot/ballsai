import { drillMotion, sessionDrills, type Drill, type Program } from './content'

// "ทายท่า", the one question of a rest day on /today (owner, 26 Dec 2026): something to come back for that lets the
// body rest. It asks about a drill of the next session, from the pictures and words the programme already has, so it
// teaches what the athlete is about to do and adds no exercise. Everyone in a programme gets the same question on
// the same day. Nothing is scored, sent or counted: the answer stays on this device.

export type RestQuestion = {
  /** What is shown: the drill's picture, or its written instruction. */
  asks: 'picture' | 'words'
  drill: Drill
  choices: Drill[]
}

const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 864e5)

/** Today's question, or null for a programme with too few drills to choose from. */
export function restQuestion(program: Program, day: string): RestQuestion | null {
  const drills = sessionDrills(program)
  if (drills.length < 3) return null
  const n = dayNumber(day), index = n % drills.length, round = Math.floor(n / drills.length)
  const drill = drills[index]
  // Steps of 1 to length-1 from the answer never meet it; two different steps give two different drills.
  const first = 1 + (n * 5 + round) % (drills.length - 1), second = 1 + (first - 1 + 1 + (round % (drills.length - 2))) % (drills.length - 1)
  const wrong = [drills[(index + first) % drills.length], drills[(index + second) % drills.length]]
  const place = (n * 7 + Math.floor(n / 3)) % 3
  // Still pictures of two running drills look alike, so only a drill that moves is asked by its picture; every other
  // round asks the same drills by their words, so the second time is a new question.
  const asks = drillMotion(drill.id) && round % 2 === 0 ? 'picture' : 'words'
  return { asks, drill, choices: [...wrong.slice(0, place), drill, ...wrong.slice(place)] }
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
const KEY = 'doensai.quiz'

/** The answer this person gave to this question on this device, or null. */
export function readAnswer(open: () => Store, userId: string, day: string, question: string): string | null {
  try {
    const kept = JSON.parse(open().getItem(KEY) ?? 'null') as { userId?: unknown; day?: unknown; question?: unknown; answer?: unknown } | null
    return kept?.userId === userId && kept.day === day && kept.question === question && typeof kept.answer === 'string' ? kept.answer : null
  } catch { return null }
}

export function keepAnswer(open: () => Store, userId: string, day: string, question: string, answer: string) {
  try { open().setItem(KEY, JSON.stringify({ userId, day, question, answer })) } catch { /* the question can be answered again */ }
}
