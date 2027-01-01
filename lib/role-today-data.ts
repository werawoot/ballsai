import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays } from '@/lib/training/schedule'
import { thaiDate } from './athlete-private'
import { bangkokIso, eventCounts } from './team-events'
import { fetchMyTeamHub } from './my-team-hub'
import { fetchMyTraining } from './training/data'
import { todaySummary } from './training/today-page'
import { trainingToday } from './training/today'
import type { MyStaffTeamRow } from './team-staff'
import { coachAction, coachFocus, guardianDay, type ChildToday, type CoachAction, type CoachEvent } from './role-today'

// The reads of /today for a coach and a guardian (lib/role-today.ts). Every read is bounded and by an indexed key;
// RLS decides what this person may see. `failed` is never shown as an empty day.

type Failure = { code?: string } | null
const report = (event: string, error: Failure) => console.error(JSON.stringify({ level: 'error', event, code: error?.code ?? null }))

// --- Coach ------------------------------------------------------------------------------------------------------

// A coach has at most 20 own teams (sql/78); the rest are tournament entries, newest first, so a team left out here
// was entered in some tournament long over.
const TEAMS_READ = 100
// A day's sessions and the next ones after it.
const COMING_READ = 30
/** Sessions whose attendance is still asked for: the last ones of a week. */
export const UNMARKED_READ = 10
/** team_join_requests_for (sql/83) returns at most this many for a team. */
export const REQUESTS_READ = 50

type PastEvent = CoachEvent & { team_event_attendance: { event_id: string }[] }
type TeamRow = { id: string; name: string; kind?: 'club' | 'entry' | null }
/** `own`: made by this coach, not one they assist; `club`: an own team that athletes join by a link. */
export type CoachTeamRef = { id: string; name: string; own: boolean; club: boolean }
export type CoachDay =
  | { state: 'failed' }
  | { state: 'noTeam'; staffInvites: number }
  | {
    state: 'day'
    teams: CoachTeamRef[]
    focus: { event: CoachEvent; team: CoachTeamRef; today: boolean; started: boolean; members: number; counts: { yes: number; no: number; waiting: number }; present: number | null; action: CoachAction } | null
    others: CoachEvent[]
    /** An own team nobody has joined: what comes before the first session. */
    empty: CoachTeamRef | null
    requests: { team: CoachTeamRef; count: number }[]
    unmarked: CoachEvent[]
    /** There may be older ones: as many sessions as are read took place in the week. */
    unmarkedMore: boolean
    staffInvites: number
  }

export async function fetchCoachDay(client: SupabaseClient, userId: string, now: number): Promise<CoachDay> {
  const [{ data: teamRows, error: teamError }, { data: staffRows, error: staffError }] = await Promise.all([
    client.from('teams').select('id, name, kind').eq('created_by', userId).order('created_at', { ascending: false }).limit(TEAMS_READ),
    client.rpc('my_staff_teams'),
  ])
  if (teamError || staffError) { report('coach_day_teams_failed', teamError ?? staffError); return { state: 'failed' } }
  const own = (teamRows ?? []) as TeamRow[]
  const staff = (staffRows ?? []) as MyStaffTeamRow[]
  const staffInvites = staff.filter(row => row.status === 'pending').length
  const teams: CoachTeamRef[] = [
    ...own.map(team => ({ id: team.id, name: team.name, own: true, club: team.kind === 'club' })),
    ...staff.filter(row => row.status === 'accepted').map(row => ({ id: row.team_id, name: row.team_name, own: false, club: false })),
  ]
  if (teams.length === 0) return { state: 'noTeam', staffInvites }
  const teamOf = new Map(teams.map(team => [team.id, team]))
  const clubs = own.filter(team => team.kind === 'club')

  // team_events_team_starts_idx (sql/70).
  const COLUMNS = 'id, team_id, kind, title, starts_at, location, reminded_at'
  const events = (columns: string) => client.from('team_events').select(columns).in('team_id', teams.map(team => team.id)).is('cancelled_at', null)
  const at = new Date(now).toISOString()
  const [coming, past, requests] = await Promise.all([
    events(COLUMNS).gt('starts_at', at).order('starts_at').limit(COMING_READ),
    // One mark is enough to know that attendance was taken.
    events(`${COLUMNS}, team_event_attendance(event_id)`).limit(1, { referencedTable: 'team_event_attendance' }).lte('starts_at', at).gte('starts_at', bangkokIso(addDays(thaiDate(new Date(now)), -7), '00:00')!).order('starts_at', { ascending: false }).limit(UNMARKED_READ),
    // Who asks to join is readable only through its function (sql/83), for the coach's own teams.
    Promise.all(clubs.map(async team => ({ team: teamOf.get(team.id)!, ...await client.rpc('team_join_requests_for', { p_team_id: team.id }) }))),
  ])
  const failed = coming.error ?? past.error ?? requests.find(item => item.error)?.error
  if (failed) { report('coach_day_events_failed', failed); return { state: 'failed' } }
  const pastEvents = (past.data ?? []) as unknown as PastEvent[]
  const { focus, today, started, others } = coachFocus([...pastEvents, ...(coming.data ?? []) as unknown as CoachEvent[]], now)

  // The roster of the session the page is about, or of the only team when it has none.
  const alone = !focus && clubs.length === 1 && teams.length === 1 ? teams[0] : null
  const rosterOf = focus?.team_id ?? alone?.id
  const pastTeams = [...new Set(pastEvents.map(event => event.team_id))]
  const none = Promise.resolve({ data: [], error: null })
  const marked = (id: string) => pastEvents.some(event => event.id === id && event.team_event_attendance.length > 0)
  const [roster, answers, came, pastRosters] = await Promise.all([
    rosterOf ? client.from('team_members').select('athlete_id').eq('team_id', rosterOf).eq('status', 'accepted').limit(1000) : none,
    focus ? client.from('team_event_responses').select('athlete_id, answer').eq('event_id', focus.id).limit(1000) : none,
    focus && marked(focus.id) ? client.from('team_event_attendance').select('athlete_id', { count: 'exact', head: true }).eq('event_id', focus.id).eq('present', true) : Promise.resolve({ count: null, error: null }),
    // A session nobody could come to has no attendance to take. One row a team says enough; an assistant reads them too.
    Promise.all(pastTeams.map(async id => ({ id, ...await client.from('team_members').select('team_id').eq('team_id', id).eq('status', 'accepted').limit(1) }))),
  ])
  const late = roster.error ?? answers.error ?? came.error ?? pastRosters.find(item => item.error)?.error
  if (late) { report('coach_day_roster_failed', late); return { state: 'failed' } }
  const members = ((roster.data ?? []) as { athlete_id: string }[]).map(row => row.athlete_id)
  const nobody = new Set(pastRosters.filter(item => !item.data?.length).map(item => item.id))

  const waiting = requests.map(item => ({ team: item.team, count: ((item.data ?? []) as unknown[]).length })).filter(item => item.count > 0)

  let about: Extract<CoachDay, { state: 'day' }>['focus'] = null
  if (focus) {
    const team = teamOf.get(focus.team_id)!
    const counts = eventCounts((answers.data ?? []) as { athlete_id: string; answer: string }[], members)
    about = {
      event: focus, team, today, started, members: members.length, counts,
      present: came.count,
      action: coachAction({ event: focus, today, started, members: members.length, asking: waiting.find(item => item.team.id === team.id)?.count ?? 0, waiting: counts.waiting, marked: marked(focus.id), own: team.own, club: team.club, now }),
    }
  }
  const unmarked = pastEvents.filter(event => event.id !== focus?.id && !nobody.has(event.team_id) && !marked(event.id))
  return {
    state: 'day', teams, focus: about, staffInvites,
    // One that is waiting for attendance is said there.
    others: others.filter(event => !unmarked.some(item => item.id === event.id)),
    empty: alone && members.length === 0 ? alone : null,
    requests: waiting, unmarked, unmarkedMore: pastEvents.length === UNMARKED_READ,
  }
}

// --- Guardian ---------------------------------------------------------------------------------------------------

/** Children shown on one page; more are on /guardian, which the page then says. */
export const CHILDREN_SHOWN = 6
const NEWS_DAYS = 7

type LinkRow = { athlete_id: string; status: string; athlete_profiles: { display_name: string | null } | { display_name: string | null }[] | null }

export type GuardianDay =
  | { state: 'failed' }
  | { state: 'noChild'; asked: boolean }
  | ({ state: 'day'; children: ChildToday[]; more: number; news: { body: string; team_name: string; unread: boolean } | null; teamFailed: boolean } & ReturnType<typeof guardianDay>)

export async function fetchGuardianDay(client: SupabaseClient, userId: string, now: number, childFallback: string): Promise<GuardianDay> {
  const today = thaiDate(new Date(now))
  const [{ data, error }, hub] = await Promise.all([
    client.from('guardian_links').select('athlete_id, status, athlete_profiles!guardian_links_athlete_id_fkey(display_name)')
      .eq('guardian_id', userId).in('status', ['accepted', 'pending']).order('requested_at', { ascending: true }),
    fetchMyTeamHub(client),
  ])
  if (error) { report('guardian_day_links_failed', error); return { state: 'failed' } }
  const links = (data ?? []) as unknown as LinkRow[]
  const accepted = links.filter(link => link.status === 'accepted')
  if (accepted.length === 0) return { state: 'noChild', asked: links.length > 0 }
  const shown = accepted.slice(0, CHILDREN_SHOWN)
  const [started, children] = await Promise.all([
    // A session that has started is no longer in the hub, yet the day is still a team day.
    client.from('team_event_responses').select('athlete_id, team_events!inner(starts_at)').in('athlete_id', shown.map(link => link.athlete_id)).eq('answer', 'yes')
      .is('team_events.cancelled_at', null).gte('team_events.starts_at', bangkokIso(today, '00:00')!).lte('team_events.starts_at', new Date(now).toISOString()),
    Promise.all(shown.map(async (link): Promise<ChildToday> => {
      const training = await fetchMyTraining(client, link.athlete_id)
      const view = training.available ? trainingToday(training, today) : null
      return { id: link.athlete_id, name: [link.athlete_profiles].flat()[0]?.display_name?.trim() || childFallback, summary: todaySummary(view), week: view?.week ?? [] }
    })),
  ])
  if (started.error) report('guardian_day_started_failed', started.error)
  const latest = hub.news[0]
  const fresh = latest && Date.parse(latest.created_at) > now - NEWS_DAYS * 86_400_000 ? latest : null
  return {
    state: 'day', children, more: accepted.length - shown.length, teamFailed: hub.failed || Boolean(started.error),
    news: fresh && { body: fresh.body, team_name: fresh.team_name, unread: !fresh.read_at },
    ...guardianDay({ children, linked: accepted.map(link => link.athlete_id), events: hub.events, today, came: ((started.data ?? []) as { athlete_id: string }[]).map(row => row.athlete_id) }),
  }
}
