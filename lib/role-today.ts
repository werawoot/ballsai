import type { MyEventRow } from '@/app/team-members/MyEventsPanel'
import { eventTimeParts } from './team-events'
import { thaiDate } from './athlete-private'
import type { TodaySummary } from './training/today-page'
import type { WeekDay } from './training/today'

// What /today opens on for a guardian and for a coach (owner, 1 Jan 2027, from the approved pictures): how today
// stands, and the one thing that waits for them. Free of React and the database (tests/role-today.test.ts); the
// reads are in role-today-data.ts.

export type DayPart = 'morning' | 'afternoon' | 'evening'
export function dayPart(iso: string): DayPart {
  const hour = Number(eventTimeParts(iso).time.slice(0, 2))
  return hour < 12 ? 'morning' : hour < 16 ? 'afternoon' : 'evening'
}
const dayOf = (iso: string) => thaiDate(new Date(iso))
const soonest = (a: { starts_at: string }, b: { starts_at: string }) => Date.parse(a.starts_at) - Date.parse(b.starts_at)

// --- Coach ------------------------------------------------------------------------------------------------------

export type CoachEvent = { id: string; team_id: string; kind: 'training' | 'match'; title: string; starts_at: string; location: string | null; reminded_at: string | null }
export type CoachFocus = { focus: CoachEvent | null; today: boolean; started: boolean; others: CoachEvent[] }

/** The session the page is about: today's next one, else today's last one, which started, else the next of another day. */
export function coachFocus(events: CoachEvent[], now: number): CoachFocus {
  const sorted = [...events].sort(soonest), day = thaiDate(new Date(now))
  const started = (event: CoachEvent) => Date.parse(event.starts_at) <= now
  const todays = sorted.filter(event => dayOf(event.starts_at) === day)
  const focus = todays.find(event => !started(event)) ?? todays.at(-1) ?? sorted.find(event => !started(event)) ?? null
  return { focus, today: todays.length > 0, started: focus !== null && started(focus), others: todays.filter(event => event !== focus) }
}

/** remind_team_event (sql/71) refuses a second reminder within this time. */
const REMIND_AGAIN_MS = 6 * 60 * 60 * 1000
export const remindedLately = (event: CoachEvent, now: number) => event.reminded_at !== null && Date.parse(event.reminded_at) > now - REMIND_AGAIN_MS

export type CoachAction = 'accept' | 'invite' | 'attendance' | 'remind' | 'plan' | 'open'
/** The one main button. `own`: the coach made the team, so may plan its matches; an assistant may not. `club`: and it takes
 * athletes by a link (sql/83), which a tournament's entry does not. `asking`: athletes waiting to be let in. */
export function coachAction({ event, today, started, members, asking, waiting, marked, own, club, now }: {
  event: CoachEvent; today: boolean; started: boolean; members: number; asking: number; waiting: number; marked: boolean; own: boolean; club: boolean; now: number
}): CoachAction {
  if (members === 0) return !club ? 'open' : asking > 0 ? 'accept' : 'invite'
  if (started) return marked ? 'open' : 'attendance'
  if (today && waiting > 0 && !remindedLately(event, now)) return 'remind'
  return event.kind === 'match' && own ? 'plan' : 'open'
}

// --- Guardian ---------------------------------------------------------------------------------------------------

export type ChildToday = { id: string; name: string; summary: TodaySummary; week: WeekDay[] }
export type ChildDay = 'unavailable' | 'trained' | 'team' | 'planned' | 'rest' | 'ended' | 'noProgramme'

/** What today is for the child, from what the child recorded and the team sessions they have not turned down. `events`
 * are the ones still to come; `came`: the children who said yes to one that started today. */
export function childDay(child: ChildToday, events: MyEventRow[], today: string, came: string[] = []): ChildDay {
  if (child.week.some(day => day.isToday && day.done)) return 'trained'
  if (came.includes(child.id) || events.some(event => event.athlete_id === child.id && event.answer !== 'no' && dayOf(event.starts_at) === today)) return 'team'
  const { state } = child.summary
  if (state === 'unavailable' || state === 'noProgramme' || state === 'ended') return state
  return state === 'train' ? 'planned' : 'rest'
}

/** The sessions of these children that nobody has answered, the soonest first. */
export const waitingAnswers = (events: MyEventRow[], children: string[]) =>
  events.filter(event => event.answer === null && children.includes(event.athlete_id)).sort(soonest)

export type NextItem =
  | { type: 'training'; date: string; program: NonNullable<TodaySummary['next']>['program'] }
  | { type: 'team'; date: string; event: MyEventRow }

/** What waits for an answer, and what comes next: an only child's own session (several have a week each that shows it) and
 * the team sessions already answered, a "no" too, which may still change. `linked`: every child, those not shown too. */
export function guardianDay({ children, linked, events, today, came = [] }: { children: ChildToday[]; linked: string[]; events: MyEventRow[]; today: string; came?: string[] }) {
  const next: NextItem[] = [
    ...(linked.length > 1 ? [] : children).flatMap((child): NextItem[] => child.summary.next ? [{ type: 'training', date: child.summary.next.date, program: child.summary.next.program }] : []),
    ...events.filter(event => event.answer !== null && linked.includes(event.athlete_id)).sort(soonest).map((event): NextItem => ({ type: 'team', date: dayOf(event.starts_at), event })),
  ]
  // A stable sort: a child's own training stays before the team's on the same day.
  return { asks: waitingAnswers(events, linked), next: next.sort((a, b) => a.date.localeCompare(b.date)), days: children.map(child => childDay(child, events, today, came)) }
}
