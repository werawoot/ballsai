import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { BarChart3, CalendarDays, ClipboardList, Dumbbell, Gauge, Link2, Megaphone, NotebookPen, Timer, Trophy, UserPlus, UsersRound } from 'lucide-react'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { teamMatchIds, teamSeasonStats, teamSheet, type MatchRow, type PerformanceRow, type RankLink, type TeamMember } from '@/lib/team-stats'
import TeamSheetActions from './TeamSheetActions'
import CoachSkillPanel, { type LatestProposal } from './CoachSkillPanel'
import { COACH_SKILL_KEYS, latestProposals, type CoachSkills, type ProposalRow, type ProposalStatus } from '@/lib/coach-skills'
import TeamEventsPanel, { type PanelEvent } from './TeamEventsPanel'
import TeamNewsPanel, { type SentAnnouncement } from './TeamNewsPanel'
import TeamTrainingPanel from './TeamTrainingPanel'
import CoachNotesPanel, { type CoachNote } from './CoachNotesPanel'
import MatchMinutesPanel, { type MinutesMatch } from './MatchMinutesPanel'
import TeamStaffPanel from './TeamStaffPanel'
import type { StaffRow } from '@/lib/team-staff'
import { minutesTotals, type MinuteEntry } from '@/lib/match-minutes'
import { rosterProfiles } from '@/lib/roster-names'
import EnterTournamentPanel, { type OpenTournament } from './EnterTournamentPanel'
import DeleteTeamPanel from './DeleteTeamPanel'
import TeamTabs from './TeamTabs'
import RecordPicker from './RecordPicker'
import JoinLinkPanel from './JoinLinkPanel'
import JoinRequestsPanel from './JoinRequestsPanel'
import { joinPath, type JoinRequestRow } from '@/lib/team-join'
import { firstTeamTab, teamInviteHref } from '@/lib/team-tabs'
import { siteUrl } from '@/lib/seo'
import { eventTimeParts } from '@/lib/team-events'
import { addWeeks, libraryDrills, weekStartOf, weekdayOf, type PlanDay } from '@/lib/team-training'
import { attendanceOpen, attendanceRates, splitEvents, type EventKind } from '@/lib/team-events'
import '../team-page.css'

// One team, for its staff (sql/75: the coach who created it, or an accepted assistant): this season's numbers per member and the team
// sheet to send an organizer or share in LINE (lib/team-stats). Reads only what RLS already
// lets the coach see, through indexed lookups: the tournament's matches
// (match_results_tournament_created_idx), then the performances of those matches
// (match_player_performances_match_idx). A team plays in one tournament, so this stays a
// few hundred rows however many teams the country has. Shown one part at a time (TeamTabs).

type TeamRow = { id: string; name: string; tournament_id: string | null; status?: string; tournaments: { name: string; start_date: string | null } | null }
type EventRow = { id: string; kind: EventKind; title: string; starts_at: string; location: string | null; cancelled_at: string | null }

export default async function TeamPage(props: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await props.params
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?next=/team-members/${encodeURIComponent(teamId)}`)
  const t = await getTranslations('teamPage')

  const { data: team } = await supabase.from('teams').select('id, name, tournament_id, status, tournaments(name, start_date)').eq('id', teamId).eq('created_by', user.id).maybeSingle()
  // The head coach reads their own team row. An accepted assistant (sql/75) cannot read
  // teams and gets the same fields through team_for_staff; before SQL75 that is missing
  // and only the head coach gets in.
  const isHead = Boolean(team)
  let staffTeam: TeamRow | null = null
  if (!isHead) {
    const { data: staffRows } = await supabase.rpc('team_for_staff', { p_team_id: teamId })
    const row = ((staffRows ?? []) as { id: string; name: string; tournament_id: string | null; tournament_name: string | null; start_date: string | null }[])[0]
    if (row) staffTeam = { id: row.id, name: row.name, tournament_id: row.tournament_id, tournaments: row.tournament_name ? { name: row.tournament_name, start_date: row.start_date } : null }
  }
  if (!team && !staffTeam) notFound()
  const typedTeam = (team as unknown as TeamRow | null) ?? (staffTeam as TeamRow)
  // Coach notes and skill ratings are the head coach's alone: an assistant's page never
  // asks for them, whatever RLS would answer.
  const headOnly = <T,>(query: PromiseLike<T>) => (isHead ? query : Promise.resolve({ data: [], error: null }))

  const now = Date.now()
  const thisWeek = weekStartOf(now), nextWeek = addWeeks(thisWeek, 1)
  const [{ data: rosterRows, error: rosterError }, { data: matchRows, error: matchError }, { data: proposalRows, error: proposalError }, { data: noteRows, error: noteError }, { data: planRows, error: planError }, { data: newsRows, error: newsError }, { data: eventRows, error: eventError }, { data: staffRows, error: staffError }] = await Promise.all([
    supabase.from('team_members').select('athlete_id').eq('team_id', teamId).eq('status', 'accepted'),
    typedTeam.tournament_id
      ? supabase.from('match_results').select('id, team_a_id, team_b_id, status, team_a_score, team_b_score, created_at').eq('tournament_id', typedTeam.tournament_id).eq('status', 'confirmed').or(`team_a_id.eq.${teamId},team_b_id.eq.${teamId}`)
      : Promise.resolve({ data: [], error: null }),
    // This coach's skill ratings for the team (sql/69; RLS shows the coach their own).
    // Before SQL69 the table is missing and the panel says the feature is not on yet.
    headOnly(supabase.from('coach_skill_assessments').select('athlete_id, status, created_at, speed, stamina, strength, technique, vision').eq('team_id', teamId).order('created_at', { ascending: false }).limit(200)),
    // Team events from 30 days back (sql/70; team_events_team_starts_idx). The save
    // function caps a team at 200 upcoming events, so this read is bounded too.
    // This coach's notes about current members (sql/73; RLS hides notes about anyone who
    // left the team and anything expired). coach_athlete_notes_team_idx.
    headOnly(supabase.from('coach_athlete_notes').select('id, athlete_id, category, body, created_at, expires_at').eq('team_id', teamId).order('created_at', { ascending: false }).limit(300)),
    // This week's and next week's plan (sql/72; primary key team_id, week_start).
    supabase.from('team_training_plans').select('week_start, days').eq('team_id', teamId).in('week_start', [thisWeek, nextWeek]),
    // The coach's last ten announcements (sql/71; team_announcements_team_created_idx).
    supabase.from('team_announcements').select('id, body, created_at, to_athletes, to_guardians').eq('team_id', teamId).order('created_at', { ascending: false }).limit(10),
    supabase.from('team_events').select('id, kind, title, starts_at, location, cancelled_at').eq('team_id', teamId).gte('starts_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()).order('starts_at', { ascending: true }).limit(250),
    // The head coach and up to three assistants (sql/75; at most 10 rows).
    supabase.rpc('team_staff_list', { p_team_id: teamId }),
  ])
  // Everything below depends only on the first batch, so it is read in one parallel round
  // (W1 finding F4): roster names, minutes, performances and their ranks, announcement
  // read counts, event answers and attendance.
  const memberRows = (rosterRows ?? []) as { athlete_id: string }[]
  const matchIds = teamMatchIds((matchRows ?? []) as MatchRow[], teamId)
  // Minutes played (sql/74): this coach's sheets and entries for the team's confirmed
  // matches (team_match_minutes_team_idx). Before SQL74 the tables are missing and the
  // panel says it is not on yet. Opponent names come from teams the coach may read.
  type ScoredMatch = MatchRow & { team_a_score: number; team_b_score: number; created_at: string }
  const scored = ((matchRows ?? []) as ScoredMatch[]).filter(match => matchIds.includes(match.id))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  const news = (newsRows ?? []) as { id: string; body: string; created_at: string; to_athletes: boolean; to_guardians: boolean }[]
  const events = (eventRows ?? []) as EventRow[]
  const eventIds = events.map(event => event.id)
  const none = Promise.resolve({ data: [], error: null })
  const [
    profiles,
    { data: sheetRows, error: sheetError }, { data: entryRows }, { data: opponentRows },
    { performanceRows, performanceError, rankRows },
    { data: recipientRows },
    { data: responseRows }, { data: attendanceRows }, { data: seasonAttendanceRows },
  ] = await Promise.all([
    // Names in a second read: team_members cannot embed athlete_profiles (lib/roster-names).
    rosterProfiles(supabase as never, memberRows.map(row => row.athlete_id), [teamId]),
    supabase.from('team_match_minutes').select('match_result_id, match_length').eq('team_id', teamId).limit(500),
    supabase.from('team_match_minute_entries').select('match_result_id, athlete_id, started, on_minute, off_minute, minutes').eq('team_id', teamId).limit(5000),
    scored.length
      ? supabase.from('teams').select('id, name').in('id', [...new Set(scored.map(match => (match.team_a_id === teamId ? match.team_b_id : match.team_a_id)))])
      : none,
    (async () => {
      const { data, error } = matchIds.length
        ? await supabase.from('match_player_performances').select('player_rank_id, goals, assists, mvp').in('match_result_id', matchIds).eq('team_id', teamId)
        : { data: [], error: null }
      const rankIds = [...new Set(((data ?? []) as PerformanceRow[]).map(row => row.player_rank_id))]
      // Whose numbers they are: two ids for a present member, open profile or not (sql/143; before it, the rating row), and
      // then the rank row, where an admin corrects the account. The rank row follows the member's profile (sql/135).
      // The rating row can go from here once sql/143 is on Production.
      const memberOfRank = async () => {
        const pairs = await supabase.rpc('team_match_athletes', { p_team_id: teamId })
        return pairs.error?.code === 'PGRST202' ? supabase.from('player_ratings').select('player_rank_id, player_id').in('player_rank_id', rankIds) : pairs
      }
      const [{ data: members, error: membersError }, { data: ranks }] = rankIds.length
        ? await Promise.all([memberOfRank(), supabase.from('player_ranks').select('id, player_id').in('id', rankIds)])
        : [{ data: [], error: null }, { data: [] }]
      return { performanceRows: data, performanceError: error ?? membersError, rankRows: [...(members ?? []), ...(ranks ?? []).map(rank => ({ player_rank_id: rank.id, player_id: rank.player_id }))] }
    })(),
    // Read counts for those announcements: one row per recipient (a team and its guardians).
    news.length ? supabase.from('team_announcement_recipients').select('announcement_id, read_at').in('announcement_id', news.map(item => item.id)) : none,
    eventIds.length ? supabase.from('team_event_responses').select('event_id, athlete_id, answer').in('event_id', eventIds) : none,
    eventIds.length ? supabase.from('team_event_attendance').select('event_id, athlete_id, present').in('event_id', eventIds) : none,
    // Attendance for the season column: every recorded session of this team, one row per
    // member per session (members x sessions; a season is a few thousand).
    eventIds.length ? supabase.from('team_event_attendance').select('athlete_id, present, team_events!inner(team_id)').eq('team_events.team_id', teamId).limit(5000) : none,
  ])
  const roster: TeamMember[] = memberRows.map(row => ({
    athleteId: row.athlete_id,
    name: profiles.get(row.athlete_id)?.display_name?.trim() || t('unnamed'),
    position: profiles.get(row.athlete_id)?.position ?? null,
  }))
  const entriesAll = (entryRows ?? []) as { match_result_id: string; athlete_id: string; started: boolean; on_minute: number | null; off_minute: number | null; minutes: number }[]
  const opponentName = new Map(((opponentRows ?? []) as { id: string; name: string }[]).map(row => [row.id, row.name]))
  const minutesMatches: MinutesMatch[] = scored.map(match => {
    const home = match.team_a_id === teamId
    const at = eventTimeParts(match.created_at)
    const opponent = opponentName.get(home ? match.team_b_id : match.team_a_id)
    return {
      id: match.id,
      label: `${at.day}/${at.month} · ${home ? match.team_a_score : match.team_b_score}-${home ? match.team_b_score : match.team_a_score}${opponent ? ` · ${opponent}` : ''}`,
      length: ((sheetRows ?? []) as { match_result_id: string; match_length: number }[]).find(row => row.match_result_id === match.id)?.match_length ?? null,
      entries: entriesAll.filter(row => row.match_result_id === match.id).map((row): MinuteEntry => ({ athleteId: row.athlete_id, started: row.started, on: row.on_minute, off: row.off_minute })),
    }
  })
  const minutesByAthlete = minutesTotals(entriesAll.filter(row => matchIds.includes(row.match_result_id)))
  const reads: Record<string, { read: number; total: number }> = {}
  for (const row of (recipientRows ?? []) as { announcement_id: string; read_at: string | null }[]) {
    const count = (reads[row.announcement_id] ??= { read: 0, total: 0 })
    count.total += 1
    if (row.read_at) count.read += 1
  }
  const sent: SentAnnouncement[] = news.map(item => ({
    id: item.id, body: item.body, createdAt: item.created_at, toAthletes: item.to_athletes, toGuardians: item.to_guardians,
    read: reads[item.id]?.read ?? 0, total: reads[item.id]?.total ?? 0,
  }))
  const answersByEvent: Record<string, Record<string, 'yes' | 'no'>> = {}
  for (const row of (responseRows ?? []) as { event_id: string; athlete_id: string; answer: 'yes' | 'no' }[]) (answersByEvent[row.event_id] ??= {})[row.athlete_id] = row.answer
  const presentByEvent: Record<string, string[]> = {}
  for (const row of (attendanceRows ?? []) as { event_id: string; athlete_id: string; present: boolean }[]) {
    const list = (presentByEvent[row.event_id] ??= [])
    if (row.present) list.push(row.athlete_id)
  }
  const toPanel = (event: EventRow): PanelEvent => ({
    id: event.id, kind: event.kind, title: event.title, startsAt: event.starts_at, location: event.location,
    answers: answersByEvent[event.id] ?? {}, present: presentByEvent[event.id] ?? null, attendanceOpen: attendanceOpen(event.starts_at, now),
  })
  const split = splitEvents(events, now)
  const planOf = (week: string) => ((planRows ?? []) as { week_start: string; days: PlanDay[] }[]).find(row => row.week_start === week)?.days ?? []
  const planWeeks = [thisWeek, nextWeek].map(week => ({ weekStart: week, days: planOf(week) }))
  const library = libraryDrills(await getLocale())
  const notes: CoachNote[] = ((noteRows ?? []) as { id: string; athlete_id: string; category: CoachNote['category']; body: string; created_at: string; expires_at: string }[])
    .map(row => ({ id: row.id, athleteId: row.athlete_id, category: row.category, body: row.body, createdAt: row.created_at, expiresAt: row.expires_at }))
  const rates = attendanceRates((seasonAttendanceRows ?? []) as { athlete_id: string; present: boolean }[])

  const stats = teamSeasonStats(roster, (performanceRows ?? []) as PerformanceRow[], (rankRows ?? []) as RankLink[])
  const sheet = teamSheet(roster)
  const failed = Boolean(rosterError || matchError || performanceError)
  const dash = (value: number | null) => (value === null ? '—' : value)
  const tournamentName = typedTeam.tournaments?.name ?? null
  const latest: Record<string, LatestProposal> = Object.fromEntries(Object.entries(latestProposals((proposalRows ?? []) as ProposalRow[])).map(([athleteId, row]) => [athleteId, {
    status: row.status as ProposalStatus,
    createdAt: row.created_at,
    skills: Object.fromEntries(COACH_SKILL_KEYS.map(key => [key, row[key] ?? null])) as CoachSkills,
  }]))
  const [ts, te, tn, tt, tc, tm, tf] = await Promise.all([getTranslations('coachSkills'), getTranslations('teamEvents'), getTranslations('teamNews'), getTranslations('teamTraining'), getTranslations('coachNotes'), getTranslations('matchMinutes'), getTranslations('teamStaff')])
  // A coach's own team (sql/78) has no tournament: the head coach can enter one from here.
  // Open tournaments are few at a time; the soonest 50 are offered.
  const isOwnTeam = isHead && !typedTeam.tournament_id
  const { data: openRows } = isOwnTeam
    ? await supabase.from('tournaments').select('id, name, start_date, location').eq('status', 'open').order('start_date', { ascending: true }).limit(50)
    : { data: [] }
  const to = await getTranslations('ownTeam')
  // Join link and open requests for an own team (ADR-011, sql/83). Before SQL83 the
  // functions are missing: the link card says the feature is not on yet.
  const [{ data: linkRows, error: linkError }, { data: requestRows }] = isOwnTeam
    ? await Promise.all([
      supabase.rpc('my_team_join_link', { p_team_id: teamId }),
      supabase.rpc('team_join_requests_for', { p_team_id: teamId }),
    ])
    : [{ data: null, error: null }, { data: null }]
  const link = linkError ? null : ((linkRows ?? []) as { token: string; open: boolean }[])[0] ?? null
  const joinRequests = (requestRows ?? []) as JoinRequestRow[]
  const tj = await getTranslations('teamJoin')
  const showSkills = isHead && roster.length > 0
  const showNotes = isHead && roster.length > 0

  // An own team's join link is on this page (TeamTabs opens its part); a tournament team's athletes are invited from the team list.
  const inviteLink = isHead && (isOwnTeam ? <a href={teamInviteHref(teamId)} data-no-progress>{t('inviteLink')}</a> : <Link href="/team-members">{t('inviteLink')}</Link>)

  return (
    <GlassPage className="tp" header={<PageHeader back={{ href: '/team-members', label: t('back') }} />} kicker={tournamentName ?? t('noTournament')} title={typedTeam.name}>
      {failed && <p className="tp-alert" role="alert">{t('loadFailed')}</p>}
      <TeamTabs first={firstTeamTab({ members: roster.length, requests: joinRequests.length, canInvite: isHead })} requests={joinRequests.length} parts={{
        events: <>
          <section className="tp-section" aria-labelledby="tp-events">
            <div className="tp-head"><h2 id="tp-events"><CalendarDays size={18} aria-hidden="true" />{te('title')}</h2><a className="tp-jump" href="#tp-news"><Megaphone size={16} aria-hidden="true" />{tn('title')}</a></div>
            <TeamEventsPanel teamId={teamId} members={roster.map(member => ({ athleteId: member.athleteId, name: member.name }))} upcoming={split.upcoming.map(toPanel)} past={split.past.map(toPanel)} ready={!eventError} />
          </section>
          <section className="tp-section" aria-labelledby="tp-news">
            <div className="tp-head"><h2 id="tp-news"><Megaphone size={18} aria-hidden="true" />{tn('title')}</h2></div>
            <TeamNewsPanel teamId={teamId} sent={sent} ready={!newsError} recipients={roster.length} />
          </section>
        </>,
        squad: <>
          {isOwnTeam && link && <section className="tp-section" aria-labelledby="tp-requests">
            <div className="tp-head"><h2 id="tp-requests"><UserPlus size={18} aria-hidden="true" />{tj('requestsTitle', { count: joinRequests.length })}</h2></div>
            <JoinRequestsPanel rows={joinRequests} />
          </section>}
          {isOwnTeam && <section className="tp-section" aria-labelledby="tp-join">
            <div className="tp-head"><h2 id="tp-join"><Link2 size={18} aria-hidden="true" />{tj('linkTitle')}</h2></div>
            <JoinLinkPanel teamId={teamId} teamName={typedTeam.name} url={link ? `${siteUrl()}${joinPath(link.token)}` : null} open={link?.open ?? false} />
          </section>}
          <section className="tp-section" aria-labelledby="tp-stats">
            <div className="tp-head"><h2 id="tp-stats"><BarChart3 size={18} aria-hidden="true" />{t('statsTitle')}</h2><span className="ui-chip is-performance">{t('statsSource')}</span></div>
            {roster.length === 0
              ? <p className="tp-empty">{t('noMembers')} {inviteLink}</p>
              // Scrolls sideways on a phone: focusable and named, so a keyboard can scroll it too (axe, e2e).
              : <div className="ui-card tp-table-card" tabIndex={0} role="region" aria-labelledby="tp-stats">
                  <table className="tp-table">
                    <thead><tr><th scope="col">{t('colName')}</th><th scope="col">{t('colMatches')}</th><th scope="col">{t('colGoals')}</th><th scope="col">{t('colAssists')}</th><th scope="col">{t('colMvps')}</th><th scope="col">{te('colAttendance')}</th><th scope="col">{tm('colMinutes')}</th></tr></thead>
                    <tbody>{stats.map(row => <tr key={row.athleteId}>
                      <th scope="row">{row.name}{row.position && <small>{row.position}</small>}</th>
                      <td>{dash(row.matches)}</td><td>{dash(row.goals)}</td><td>{dash(row.assists)}</td><td>{dash(row.mvps)}</td><td>{rates[row.athleteId] ? `${rates[row.athleteId].percent}%` : '—'}</td><td>{minutesByAthlete[row.athleteId]?.minutes ?? '—'}</td>
                    </tr>)}</tbody>
                  </table>
                  <p className="tp-note">{t('statsNote')}</p>
                </div>}
          </section>
          <section className="tp-section" aria-labelledby="tp-sheet">
            <div className="tp-head"><h2 id="tp-sheet"><ClipboardList size={18} aria-hidden="true" />{t('sheetTitle')}</h2></div>
            {sheet.length === 0
              ? <p className="tp-empty">{t('noMembers')}</p>
              : <>
                  <div className="tp-sheet" id="team-sheet">
                    <b className="tp-sheet-team">{typedTeam.name}</b>
                    {tournamentName && <span className="tp-sheet-meta">{tournamentName}</span>}
                    <ol className="tp-sheet-list">{sheet.map(row => <li key={row.no}><span>{row.no}</span><b>{row.name}</b><em>{row.position ?? '—'}</em></li>)}</ol>
                    <small className="tp-sheet-foot">{t('sheetPrivacy')}</small>
                  </div>
                  <TeamSheetActions teamName={typedTeam.name} tournamentName={tournamentName} rows={sheet} />
                </>}
          </section>
        </>,
        plan: <>
          <section className="tp-section" aria-labelledby="tp-training">
            <div className="tp-head"><h2 id="tp-training"><Dumbbell size={18} aria-hidden="true" />{tt('title')}</h2></div>
            <TeamTrainingPanel teamId={teamId} weeks={planWeeks} today={weekdayOf(now)} library={library} ready={!planError} />
          </section>
        </>,
        notes: <>
          {roster.length === 0 && <p className="tp-empty">{t('noMembers')} {inviteLink}</p>}
          <RecordPicker parts={[
            ...(showNotes ? [{ key: 'notes' as const, panel: <section className="tp-section" aria-labelledby="tp-notes">
              <div className="tp-head"><h2 id="tp-notes"><NotebookPen size={18} aria-hidden="true" />{tc('title')}</h2><span className="ui-chip is-coach">{t('coachChip')}</span></div>
              <CoachNotesPanel teamId={teamId} members={roster.map(member => ({ athleteId: member.athleteId, name: member.name }))} notes={notes} ready={!noteError} />
            </section> }] : []),
            ...(roster.length > 0 ? [{ key: 'minutes' as const, panel: <section className="tp-section" aria-labelledby="tp-minutes">
              <div className="tp-head"><h2 id="tp-minutes"><Timer size={18} aria-hidden="true" />{tm('title')}</h2><span className="ui-chip is-coach">{tm('source')}</span></div>
              <MatchMinutesPanel teamId={teamId} members={roster.map(member => ({ athleteId: member.athleteId, name: member.name }))} matches={minutesMatches} ready={!sheetError} />
            </section> }] : []),
            ...(showSkills ? [{ key: 'skills' as const, panel: <section className="tp-section" aria-labelledby="tp-skills">
              <div className="tp-head"><h2 id="tp-skills"><Gauge size={18} aria-hidden="true" />{ts('title')}</h2><span className="ui-chip is-coach">{t('coachChip')}</span></div>
              <CoachSkillPanel teamId={teamId} members={roster.map(member => ({ athleteId: member.athleteId, name: member.name }))} latest={latest} ready={!proposalError} />
            </section> }] : []),
          ]} />
        </>,
        manage: <>
          {isOwnTeam && <section className="tp-section" aria-labelledby="tp-enter">
            <div className="tp-head"><h2 id="tp-enter"><Trophy size={18} aria-hidden="true" />{to('enter')}</h2></div>
            <EnterTournamentPanel teamId={teamId} members={roster.map(member => ({ id: member.athleteId, name: member.name }))} tournaments={(openRows ?? []) as OpenTournament[]} />
          </section>}
          <section className="tp-section" aria-labelledby="tp-staff">
            <div className="tp-head"><h2 id="tp-staff"><UsersRound size={18} aria-hidden="true" />{tf('title')}</h2></div>
            <TeamStaffPanel teamId={teamId} rows={(staffRows ?? []) as StaffRow[]} isHead={isHead} ready={!staffError} />
          </section>
          {/* Delete my team (sql/79): the head coach only, and only while the team is a draft. */}
          {isHead && (typedTeam.status === 'draft'
            ? <DeleteTeamPanel teamId={teamId} teamName={typedTeam.name} />
            : <p className="tp-note tp-danger-locked">{to('deleteLocked')}</p>)}
        </>,
      }} />
    </GlassPage>
  )
}
