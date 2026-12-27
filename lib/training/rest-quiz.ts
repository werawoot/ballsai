import { drillMotion, sessionDrills, type Drill, type Program } from './content'

// "ทายท่า", the one question of a rest day on /today (owner, 26 Dec 2026): something to come back for that lets the
// body rest. It asks about a drill of the next session, from the pictures and words the programme already has, so it
// teaches what the athlete is about to do and adds no exercise. Everyone in a programme gets the same question on
// the same day. Nothing is scored, sent or counted: the answer stays on this device.

export type RestQuestion = {
  /** picture: which drill is this picture; pictures: which picture is done as written; words: which name. */
  asks: 'picture' | 'pictures' | 'words'
  drill: Drill
  choices: Drill[]
}

// Pairs whose pictures could each be called by the other's name: dribbling past cones is a zigzag too.
const ALIKE = [['b2-cone-gates', 'b6-zigzag'], ['b4-fake-and-go', 'b6-zigzag']]
const alike = (a: string, b: string) => ALIKE.some(pair => pair.includes(a) && pair.includes(b))
const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 864e5)

/** Today's question, or null for a programme with too few drills to choose from. */
export function restQuestion(program: Program, day: string): RestQuestion | null {
  const drills = sessionDrills(program), today = dayNumber(day)
  // Rest days fall on the same weekdays every week, so each week starts four drills further on: with the 7, 8 and 12
  // drills of our programmes a weekday comes to every one of them (tests/rest-quiz.test.ts).
  const n = today + 4 * Math.floor(today / 7), drill = drills[n % drills.length], round = Math.floor(n / drills.length)
  const others = drill ? drills.filter(other => other !== drill && !alike(other.id, drill.id)) : []
  if (others.length < 2) return null
  const first = (n * 5 + round) % others.length, second = (first + 1 + (round % (others.length - 1))) % others.length
  const wrong = [others[first], others[second]], place = (n * 7 + Math.floor(n / 3)) % 3
  // The still pictures of two running drills look alike, so only drills that move are asked by picture. The words of a
  // drill often hold its name, so where there are good pictures they are matched to a picture, not to a name.
  const moves = [drill, ...wrong].every(item => drillMotion(item.id))
  return { asks: !moves ? 'words' : round % 2 === 0 ? 'picture' : 'pictures', drill, choices: [...wrong.slice(0, place), drill, ...wrong.slice(place)] }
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
