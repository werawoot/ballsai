// A small, stateful stand-in for Supabase (auth, PostgREST and the slips bucket of Storage) for the browser end-to-end test
// (scripts/e2e/*-flow.mjs). It keeps rows in memory, applies the PostgREST filters the
// app uses (eq, neq, is, lt, lte, gt, gte, in, not.<op>), order, limit and offset, answers HEAD
// counts, single-object reads and inserts, and enforces the unique keys of the real tables that
// the flow can hit (sql/63: one active enrollment per athlete and programme, one check-in per
// enrollment per day; sql/96: one self-test result per test per day).
//
// The functions the flows call check what their SQL checks (sql/95 set_my_training_goal, sql/96
// record_my_self_test and delete_my_self_test; the own-team functions of sql/78, 79 and 83 for
// coach-flow.mjs; create_tournament_team_safely, invite_team_member, respond_team_invite and
// submit_tournament_team_safely of sql/18, 20 and 99 for registration-flow.mjs, against a seeded,
// read-only tournaments table) and raise the same error codes. A slip upload goes to an in-memory
// slips bucket (state.storage); a payment needs a submitted team (sql/20) and is one per team (sql/80). Locks and RLS are
// not modelled: the caller is whoever the bearer token names, and every row is visible.
//
// Anything it does not know (a table, a function, a filter operator) is answered with 501 and
// recorded in state.unknown, so the test fails instead of passing on an empty answer. The
// tables in EMPTY_BY_DESIGN are ones the pages read that this flow has no rows for.
import http from 'node:http'

export const E2E_ATHLETE = '11111111-1111-4111-8111-111111111111'
// Signed up a moment ago: no role, no athlete profile.
export const E2E_NEW = '88888888-8888-4888-8888-888888888888'
export const E2E_GUARDIAN = '22222222-2222-4222-8222-222222222222'
export const E2E_COACH = '44444444-4444-4444-8444-444444444444'
// The organizer of the tournaments registration-flow.mjs seeds (profiles.role 'organizer').
export const E2E_ORGANIZER = '66666666-6666-4666-8666-666666666666'
// An admin (profiles.role 'admin'), so the /admin pages can be opened and looked at (admin glass, 3 Dec 2026).
export const E2E_ADMIN = '77777777-7777-4777-8777-777777777777'

export const bangkokToday = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)
/** Where a page's fake clock starts: 50 minutes ago, but today in Bangkok, so running it ahead late in the evening stays today. */
export const fakeClockStart = () => Math.max(Date.now() - 50 * 60e3, Date.parse(`${bangkokToday()}T00:00:00+07:00`))

const READ_ONLY = new Set(['organizer_requests', 'tournaments', 'match_results', 'player_ranks', 'player_ratings', 'team_events', 'team_event_responses', 'team_event_attendance'])
const TABLES = ['measurement_consent', 'measurement_access', 'consent_records', 'profiles', 'organizer_requests', 'tournaments', 'payments', 'athlete_profiles', 'guardian_links', 'training_enrollments', 'training_checkins', 'athlete_training_goals', 'athlete_self_tests', 'teams', 'team_members', 'team_join_links', 'team_join_requests', 'team_staff', 'run_logs', 'run_goals', 'athlete_profile_holds', 'match_results', 'player_ranks', 'player_ratings', 'team_events', 'team_event_responses', 'team_event_attendance', 'notifications']
// Read by the training pages (team_members), /career and the
// /team-members inboxes; this athlete has no rows in any of them.
const EMPTY_BY_DESIGN = new Set(['organizer_revocations', 'athlete_skill_assessments', 'coach_attestations', 'coach_skill_assessments', 'coach_athlete_notes', 'team_training_plans', 'team_announcements', 'team_match_minutes', 'team_match_minute_entries', 'athlete_highlights', 'athlete_videos', 'athlete_progress', 'athlete_xp_events', 'athlete_badges', 'public_ranking_provinces', 'public_athlete_rankings', 'public_athlete_directory', 'athlete_achievements', 'rating_events'])

export function createState({ athleteBirthDate = '2012-03-04', tournaments = [] } = {}) {
  const users = {
    [E2E_ATHLETE]: { id: E2E_ATHLETE, email: 'e2e-athlete@example.com', aud: 'authenticated', role: 'authenticated' },
    [E2E_NEW]: { id: E2E_NEW, email: 'e2e-new@example.com', aud: 'authenticated', role: 'authenticated' },
    [E2E_GUARDIAN]: { id: E2E_GUARDIAN, email: 'e2e-guardian@example.com', aud: 'authenticated', role: 'authenticated' },
    [E2E_COACH]: { id: E2E_COACH, email: 'e2e-coach@example.com', aud: 'authenticated', role: 'authenticated' },
    [E2E_ORGANIZER]: { id: E2E_ORGANIZER, email: 'e2e-organizer@example.com', aud: 'authenticated', role: 'authenticated' },
    [E2E_ADMIN]: { id: E2E_ADMIN, email: 'e2e-admin@example.com', aud: 'authenticated', role: 'authenticated' },
  }
  return {
    users,
    tables: {
      profiles: [
        { id: E2E_ATHLETE, full_name: 'ทดสอบ อัตโนมัติ', role: 'player', onboarding_persona: 'athlete', onboarding_completed_at: '2026-01-01T00:00:00Z' },
        { id: E2E_NEW, full_name: null, role: 'player', onboarding_persona: null, onboarding_completed_at: null },
        { id: E2E_GUARDIAN, full_name: 'ผู้ปกครอง ทดสอบ', role: 'player', onboarding_persona: 'guardian', onboarding_completed_at: '2026-01-01T00:00:00Z' },
        { id: E2E_COACH, full_name: 'โค้ช ทดสอบ', role: 'player', onboarding_persona: 'coach_organizer', province: 'เชียงใหม่', onboarding_completed_at: '2026-01-01T00:00:00Z' },
        { id: E2E_ORGANIZER, full_name: 'ผู้จัด ทดสอบ', role: 'organizer', onboarding_persona: 'coach_organizer', onboarding_completed_at: '2026-01-01T00:00:00Z' },
        { id: E2E_ADMIN, full_name: 'แอดมิน ทดสอบ', role: 'admin', onboarding_completed_at: '2026-01-01T00:00:00Z' },
      ],
      athlete_profiles: [{ user_id: E2E_ATHLETE, created_at: '2026-01-01T00:00:00Z', display_name: 'ทดสอบ อัตโนมัติ', position: 'MF', province: 'กรุงเทพมหานคร', is_public: false, verification_level: 'self', birth_date: athleteBirthDate, guardian_consent_at: '2026-01-01T00:00:00Z' }],
      // The embedded athlete_profiles object stands in for PostgREST's resource embedding.
      guardian_links: [{ id: 'gl-1', guardian_id: E2E_GUARDIAN, athlete_id: E2E_ATHLETE, status: 'accepted', consent_at: '2026-01-01T00:00:00Z', athlete_profiles: { display_name: 'ทดสอบ อัตโนมัติ' } }],
      training_enrollments: [],
      measurement_consent: [],
      consent_records: [],
      measurement_access: [],
      training_checkins: [],
      athlete_training_goals: [],
      athlete_self_tests: [], terms_acceptances: [],
      // An admin's hide of an athlete profile (sql/120); none by default.
      athlete_profile_holds: [],
      // Requests to be an organizer (sql/89): a flow seeds one.
      organizer_requests: [],
      // Tournaments a flow passes in (registration-flow.mjs); none by default, as before.
      tournaments,
      teams: [],
      team_members: [],
      team_join_links: [],
      team_join_requests: [],
      team_staff: [],
      payments: [],
      run_logs: [],
      run_goals: [],
      // Written only by record_match_result (sql/132); a flow seeds the ranks it needs.
      match_results: [],
      player_ranks: [],
      player_ratings: [],
      // Team sessions (sql/70): a flow seeds them; their answers and marks come through the functions.
      team_events: [],
      team_event_responses: [],
      team_event_attendance: [],
      notifications: [],
    },
    // Files uploaded to Storage: { bucket, path, contentType, size, owner, bytes }. Only the slips bucket.
    storage: [],
    // Signed URLs handed out for those files: { token, bucket, path, expiresIn, expiresAt, by }.
    signedUrls: [],
    writes: [],
    unknown: [],
    // Every request, in order, for the failure report of a step: [ms, source, method, path]; source
    // is 'mock' from the app's server, 'mock-b' from the browser tab, 'browser' for RSC requests.
    trace: [],
  }
}

// A row conflicts when every key matches and, for a partial index, the row is inside it.
const UNIQUE = {
  athlete_profiles: { keys: ['user_id'] },
  training_enrollments: { keys: ['athlete_id', 'program_id'], where: row => row.status === 'active' },
  training_checkins: { keys: ['enrollment_id', 'session_date'] },
  athlete_self_tests: { keys: ['athlete_id', 'test_key', 'test_date'] },
  // sql/105 (was sql/80): one payment per team that is not rejected.
  payments: { keys: ['team_id'], where: row => row.status !== 'rejected' },
}

const OPERATORS = new Set(['ilike', 'eq', 'neq', 'is', 'lt', 'lte', 'gt', 'gte', 'in', 'not'])

function matches(row, key, raw) {
  // A filter on an embedded table (tournaments.organizer_id) reads the embedded row.
  const value = key.includes('.') ? key.split('.').reduce((item, part) => item?.[part], row) : row[key]
  const [op, ...rest] = raw.split('.')
  const arg = rest.join('.')
  switch (op) {
    // An array is written {0,2} in a filter, as Postgres does.
    case 'eq': return (Array.isArray(value) ? `{${value}}` : String(value)) === arg
    // Only %text%, as /match-plan searches.
    case 'ilike': return String(value ?? '').toLowerCase().includes(arg.replace(/^%|%$/g, '').toLowerCase())
    case 'neq': return String(value) !== arg
    case 'is': return arg === 'null' ? value == null : String(value) === arg
    case 'lt': return value != null && String(value) < arg
    case 'lte': return value != null && String(value) <= arg
    case 'gt': return value != null && String(value) > arg
    case 'gte': return value != null && String(value) >= arg
    case 'in': return arg.replace(/^\(|\)$/g, '').split(',').map(item => item.replace(/^"|"$/g, '')).includes(String(value))
    case 'not': return !matches(row, key, arg)
  }
}

const QUERY_PARAMS = new Set(['select', 'order', 'limit', 'offset',
  // Of an embedded list: applied where it is embedded (withEmbeds).
  'team_event_attendance.limit'])

// The filter operators of a request that the mock cannot apply, or [] when it can apply all.
function unsupported(params) {
  return [...params.entries()].filter(([key, raw]) => !QUERY_PARAMS.has(key) && (!OPERATORS.has(raw.split('.')[0]) || (raw.startsWith('not.') && !OPERATORS.has(raw.split('.')[1])))).map(([key, raw]) => `${key}=${raw}`)
}

function query(rows, params) {
  let out = rows.filter(row => [...params.entries()].every(([key, raw]) => QUERY_PARAMS.has(key) || matches(row, key, raw)))
  const order = params.get('order')
  if (order) {
    const keys = order.split(',').map(part => { const [key, dir] = part.split('.'); return { key, desc: dir === 'desc' } })
    out = [...out].sort((a, b) => {
      for (const { key, desc } of keys) {
        const left = a[key] ?? ''; const right = b[key] ?? ''
        if (left < right) return desc ? 1 : -1
        if (left > right) return desc ? -1 : 1
      }
      return 0
    })
  }
  const offset = Number(params.get('offset') || 0)
  const limit = params.has('limit') ? Number(params.get('limit')) : Infinity
  return { total: out.length, rows: out.slice(offset, offset + limit) }
}

const raise = (status, code, message) => ({ status, body: { code, message, details: null, hint: null } })
const SELF_TEST_RANGES = { juggling: [0, 1000], plank: [0, 120], long_jump: [10, 400] }

function yearsBefore(day, years) {
  const [y, m, d] = day.split('-').map(Number)
  const date = new Date(Date.UTC(y - years, m - 1, d))
  if (date.getUTCMonth() !== m - 1) date.setUTCDate(0) // 29 Feb → 28 Feb, as Postgres does
  return date.toISOString().slice(0, 10)
}

const PROFILE_HOME_ATHLETE_COLUMNS = ['user_id', 'display_name', 'sport', 'position', 'province', 'height_cm', 'weight_kg',
  'current_team', 'bio', 'profile_image_url', 'is_public', 'verification_level', 'verified_at', 'created_at', 'updated_at']
const pick = (row, columns) => Object.fromEntries(columns.map(column => [column, row[column] ?? null]))

// sql/134: joining a team needs a birth date and, under 11, an accepted guardian link with its consent time.
function teamAgeGate(t, athleteId) {
  const born = t.athlete_profiles.find(row => row.user_id === athleteId)?.birth_date
  if (!born) return 'TEAM_BIRTH_DATE_REQUIRED'
  const eleven = new Date(); eleven.setFullYear(eleven.getFullYear() - 11)
  const linked = t.guardian_links.some(row => row.athlete_id === athleteId && row.status === 'accepted' && row.consent_at)
  return born > eleven.toISOString().slice(0, 10) && !linked ? 'TEAM_GUARDIAN_REQUIRED' : null
}
// The rows of my_team_memberships (sql/82) for the caller.
function myMemberships(t, me, limit) {
  const capped = Math.min(Math.max(1, Math.floor(Number(limit) || 50)), 100)
  return t.team_members.filter(row => row.athlete_id === me)
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    .slice(0, capped)
    .map(row => {
      const team = t.teams.find(item => item.id === row.team_id)
      const tournament = team?.tournament_id ? t.tournaments.find(item => item.id === team.tournament_id) : null
      return {
        member_id: row.id, team_id: row.team_id, status: row.status, invited_at: row.invited_at ?? null, created_at: row.created_at ?? null,
        team_name: team?.name ?? null, team_status: team?.status ?? null, team_kind: team?.kind ?? null,
        tournament_name: tournament?.name ?? null, tournament_location: tournament?.location ?? null,
      }
    })
}

// The rows of my_upcoming_team_events (sql/70): the sessions to come of the caller and of a guardian's children.
function myEvents(t, me) {
  const people = [me, ...t.guardian_links.filter(row => row.guardian_id === me && row.status === 'accepted' && row.consent_at).map(row => row.athlete_id)]
  return t.team_events.filter(event => !event.cancelled_at && event.starts_at > new Date().toISOString())
    .flatMap(event => t.team_members.filter(row => row.team_id === event.team_id && row.status === 'accepted' && people.includes(row.athlete_id)).map(row => ({
      event_id: event.id, team_id: event.team_id, team_name: t.teams.find(team => team.id === event.team_id)?.name, kind: event.kind, title: event.title, starts_at: event.starts_at,
      location: event.location ?? null, note: event.note ?? null, athlete_id: row.athlete_id, athlete_name: t.athlete_profiles.find(item => item.user_id === row.athlete_id)?.display_name ?? '',
      answer: t.team_event_responses.find(item => item.event_id === event.id && item.athlete_id === row.athlete_id)?.answer ?? null,
    }))).sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 30)
}

// The read rules of sql/135: a rank row goes with the profile behind it. A visitor reads only public profiles; for a
// signed-in caller the mock leaves athlete_profiles open, as before.
function readable(state, me, table, rows) {
  if (!['player_ranks', 'athlete_profiles'].includes(table) || isAdmin(state, me)) return rows
  const open = new Set(state.tables.athlete_profiles.filter(row => row.is_public).map(row => row.user_id))
  if (table === 'athlete_profiles') return me ? rows : rows.filter(row => open.has(row.user_id))
  const guards = athlete => state.tables.guardian_links.some(row => row.guardian_id === me && row.athlete_id === athlete && row.status === 'accepted' && row.consent_at)
  return rows.filter(row => !row.player_id || open.has(row.player_id) || (me && (row.player_id === me || guards(row.player_id))))
}
const isAdmin = (state, me) => state.tables.profiles.some(row => row.id === me && row.role === 'admin')

// PostgREST resource embedding, for the reads the organizer pages make: a team's or a payment's
// tournament (tournaments(...), and tournaments!inner(...), which drops rows without one) and the
// team owner's email (profiles:created_by(email)). Copies of the rows; the stored rows are untouched.
function withEmbeds(state, table, rows, select) {
  let out = rows
  if (['teams', 'payments'].includes(table) && /\btournaments(!inner)?\(/.test(select)) {
    out = out.map(row => (row.tournament_id ? { ...row, tournaments: state.tables.tournaments.find(item => item.id === row.tournament_id) ?? null } : row))
    if (select.includes('tournaments!inner(')) out = out.filter(row => row.tournaments)
  }
  if (table === 'team_event_responses' && select.includes('team_events!inner(')) {
    out = out.map(row => ({ ...row, team_events: state.tables.team_events.find(item => item.id === row.event_id) })).filter(row => row.team_events)
  }
  if (table === 'team_events' && select.includes('team_event_attendance(')) {
    out = out.map(row => ({ ...row, team_event_attendance: state.tables.team_event_attendance.filter(item => item.event_id === row.id).slice(0, 1) }))
  }
  if (table === 'teams' && select.includes('profiles:created_by(')) {
    out = out.map(row => ({ ...row, profiles: { email: state.users[row.created_by]?.email ?? null } }))
  }
  return out
}

// team_status_transition_guard (sql/102): for anyone but an admin, a team's status moves only
// draft→pending, pending→rejected, and pending→confirmed when the tournament is free or the
// team's payment is confirmed. The refusal message, or null when the change is allowed.
function teamStatusRefusal(state, me, row, next) {
  if (next === row.status || isAdmin(state, me)) return null
  if (row.status === 'draft' && next === 'pending') return null
  if (row.status === 'pending' && next === 'rejected') return null
  if (row.status === 'pending' && next === 'confirmed') {
    const fee = Number(state.tables.tournaments.find(item => item.id === row.tournament_id)?.fee ?? 0)
    const paid = state.tables.payments.some(payment => payment.team_id === row.id && payment.status === 'confirmed')
    return fee <= 0 || paid ? null : 'TEAM_PAYMENT_REQUIRED'
  }
  return 'TEAM_STATUS_TRANSITION'
}

const MOCK_DELAY_MS = Number(process.env.E2E_MOCK_DELAY_MS) || 0
// A request from the browser tab (mock-b in the trace) rather than from the app's server render.
const fromBrowser = req => /Mozilla/.test(req.headers['user-agent'] ?? '')

function reminderOf(state, me, athleteId) {
  const t = state.tables, born = t.athlete_profiles.find(row => row.user_id === athleteId)?.birth_date
  const alone = born && born <= `${Number(bangkokToday().slice(0, 4)) - 11}${bangkokToday().slice(4)}`
  const row = (t.training_reminders ?? []).find(item => item.user_id === me && item.athlete_id === athleteId)
  const linked = (t.guardian_links ?? []).some(link => link.guardian_id === me && link.athlete_id === athleteId && link.status === 'accepted')
  const role = !born ? 'none' : athleteId === me ? (alone ? 'self' : 'guardian_first') : linked && (!alone || row) ? 'guardian' : 'none'
  return { role, key: state.pushKey ?? null, at: row?.send_at ?? null, since: row?.created_at ?? null, guarded: athleteId === me && (t.training_reminders ?? []).some(item => item.athlete_id === me && item.user_id !== me), paused: Boolean(row?.paused_at) }
}

// The consents of sql/138: who gave what for whom, and what goes when one is taken back.
const isAdult = (state, id) => { const born = state.tables.athlete_profiles.find(row => row.user_id === id)?.birth_date, day = bangkokToday(); return Boolean(born) && born <= `${Number(day.slice(0, 4)) - 20}${day.slice(4)}` }
const linkedTo = (state, guardian, id) => state.tables.guardian_links.some(row => row.guardian_id === guardian && row.athlete_id === id && row.status === 'accepted')
const consented = (state, id, purpose) => state.tables.consent_records.some(row => row.athlete_id === id && row.purpose === purpose && !row.withdrawn_at && (row.given_by === id ? isAdult(state, id) : linkedTo(state, row.given_by, id)))
// sql/144: a height and how hard a session felt are kept from 20; once a version of the consents is on, with the consent.
const mayKeepHealth = (state, id) => state.consentVersion ? consented(state, id, 'health') : isAdult(state, id)
// The same file: runs and self-tests only for someone known to be 20 or over.
const youngRefusal = (state, id) => isAdult(state, id) ? null : state.tables.athlete_profiles.find(row => row.user_id === id)?.birth_date ? 'HEALTH_RECORD_ADULTS_ONLY' : 'TRAINING_BIRTH_DATE_REQUIRED'
function giveConsent(state, id, by, purpose) {
  const open = state.tables.consent_records.some(row => row.athlete_id === id && row.given_by === by && row.purpose === purpose && !row.withdrawn_at)
  if (!open) state.tables.consent_records.push({ id: crypto.randomUUID(), athlete_id: id, given_by: by, purpose, version: state.consentVersion.version, given_at: new Date().toISOString(), withdrawn_at: null })
}
function takeBack(state, which, settle) {
  if (!state.consentVersion) return
  for (const row of state.tables.consent_records) if (!row.withdrawn_at && which(row)) row.withdrawn_at = new Date().toISOString()
  const profile = state.tables.athlete_profiles.find(row => row.user_id === settle)
  if (!profile) return
  if (!consented(state, settle, 'health')) { profile.height_cm = null; for (const row of state.tables.training_checkins) if (row.athlete_id === settle) row.effort = null }
  if (!isAdult(state, settle) && !consented(state, settle, 'public')) profile.is_public = false
}

function rpc(state, me, name, body) {
  const today = bangkokToday()
  const t = state.tables
  const athlete = t.athlete_profiles.find(row => row.user_id === me)
  switch (name) {
    // The training reminder (sql/129), in short: who may, the time, the pause and the phones. Seed state.pushKey to offer it.
    case 'push_public_key': return { status: 200, body: state.pushKey ?? null }
    // revoke_guardian_link (sql/136): the guardian's own link; when an accepted one ends with no other left, the child's profile
    // is no longer public. A request that was not accepted only ends.
    case 'revoke_guardian_link': {
      const link = t.guardian_links.find(row => row.id === body.p_link_id && row.guardian_id === me)
      if (!link) return { status: 403, body: { code: '42501', message: 'GUARDIAN_LINK_NOT_FOUND' } }
      const before = link.status
      if (['pending', 'accepted'].includes(before)) link.status = 'revoked'
      if (before !== 'accepted') return { status: 200, body: null }
      takeBack(state, row => row.athlete_id === link.athlete_id && row.given_by === me, link.athlete_id)
      if (!t.guardian_links.some(row => row.athlete_id === link.athlete_id && row.status === 'accepted' && row.consent_at)) Object.assign(t.athlete_profiles.find(row => row.user_id === link.athlete_id) ?? {}, { guardian_consent_at: null, is_public: false })
      return { status: 200, body: null }
    }
    // request_guardian_link (sql/136): the child must have an account and an athlete profile; asking again opens the same row,
    // unless it is accepted already.
    // The embedded name is not the guardian's to read before the child accepts (RLS on athlete_profiles).
    // With a version of the words on (sql/138) only the second works, and it keeps the boxes that were ticked.
    case 'request_guardian_link':
    case 'request_guardian_link_with_consents': {
      const boxes = name === 'request_guardian_link_with_consents'
      if (!boxes && state.consentVersion) return { status: 403, body: { code: '42501', message: 'permission denied for function request_guardian_link' } }
      if (boxes && body.p_version !== state.consentVersion?.version) return { status: 400, body: { code: 'P0001', message: 'CONSENT_TEXT_CHANGED' } }
      const child = Object.values(state.users).find(user => user.email === String(body.p_athlete_email ?? '').trim().toLowerCase())
      const refuse = message => ({ status: 400, body: { code: 'P0001', message } })
      if (!boxes && body.p_confirm_consent !== true) return refuse('CONSENT_REQUIRED')
      if (!child) return refuse('ATHLETE_NOT_FOUND')
      if (!t.athlete_profiles.some(row => row.user_id === child.id)) return refuse('ATHLETE_PROFILE_REQUIRED')
      let link = t.guardian_links.find(row => row.guardian_id === me && row.athlete_id === child.id)
      if (link?.status === 'accepted') return refuse('GUARDIAN_ALREADY_LINKED')
      if (!link) t.guardian_links.push(link = { id: crypto.randomUUID(), guardian_id: me, athlete_id: child.id })
      Object.assign(link, { status: 'pending', consent_at: new Date().toISOString(), requested_at: new Date().toISOString(), athlete_profiles: null })
      if (boxes) {
        takeBack(state, row => row.athlete_id === child.id && row.given_by === me)
        for (const [purpose, ticked] of [['training', true], ['health', body.p_health], ['public', body.p_public]]) if (ticked && (purpose === 'training' || !isAdult(state, child.id))) giveConsent(state, child.id, me, purpose)
      }
      return { status: 200, body: link.id }
    }
    // consent_form and set_consent (sql/138), in short. Seed state.consentVersion = { version, texts } to switch them on.
    case 'consent_form': return { status: 200, body: !state.consentVersion ? null : { ...state.consentVersion, people: Object.fromEntries((body.p_athlete_ids ?? [])
      .filter(id => t.athlete_profiles.some(row => row.user_id === id) && (id === me || linkedTo(state, me, id)))
      .map(id => [id, { adult: isAdult(state, id), health: consented(state, id, 'health'), public: isAdult(state, id) ? Boolean(t.athlete_profiles.find(row => row.user_id === id).is_public) : consented(state, id, 'public') }])) } }
    case 'set_consent': {
      const id = body.p_athlete_id, adult = isAdult(state, id), own = id === me
      if ((!own && !linkedTo(state, me, id)) || (adult && (!own || body.p_purpose === 'public')) || (!adult && own && body.p_given)) return { status: 403, body: { code: '42501', message: 'CONSENT_NOT_ALLOWED' } }
      if (!body.p_given) takeBack(state, row => row.athlete_id === id && row.purpose === body.p_purpose, id)
      else if (body.p_version !== state.consentVersion?.version) return { status: 400, body: { code: 'P0001', message: 'CONSENT_TEXT_CHANGED' } }
      else giveConsent(state, id, me, body.p_purpose)
      return { status: 200, body: null }
    }
    // respond_guardian_link (sql/21): the athlete answers a guardian's open request.
    case 'respond_guardian_link': {
      const link = t.guardian_links.find(row => row.id === body.p_link_id && row.athlete_id === me && row.status === 'pending')
      if (!link) return { status: 403, body: { code: '42501', message: 'GUARDIAN_LINK_NOT_FOUND' } }
      link.status = body.p_status
      if (link.status === 'declined') takeBack(state, row => row.athlete_id === me && row.given_by === link.guardian_id)
      if (link.status === 'accepted') Object.assign(t.athlete_profiles.find(row => row.user_id === me) ?? {}, { guardian_consent_at: link.consent_at ?? new Date().toISOString() })
      if (link.status === 'accepted') link.athlete_profiles = { display_name: t.athlete_profiles.find(row => row.user_id === me)?.display_name }
      return { status: 200, body: null }
    }
    // respond_team_staff (sql/75), in short: the invitation is answered and leaves the list. Seed state.staffTeams.
    case 'respond_team_staff': state.staffTeams = (state.staffTeams ?? []).filter(row => row.staff_id !== body.p_staff_id); return { status: 200, body: body.p_accept ? 'accepted' : 'declined' }
    case 'my_reminded_athlete': return { status: 200, body: (t.training_reminders ?? []).filter(row => row.user_id === me).sort((a, b) => Number(b.athlete_id === me) - Number(a.athlete_id === me))[0]?.athlete_id ?? null }
    case 'my_training_reminder': return { status: 200, body: reminderOf(state, me, body.p_athlete_id) }
    case 'save_training_reminder': {
      if (!['self', 'guardian'].includes(reminderOf(state, me, body.p_athlete_id).role)) return { status: 403, body: { code: '42501', message: 'REMINDER_NOT_ALLOWED' } }
      const rows = t.training_reminders ??= [], row = rows.find(item => item.user_id === me && item.athlete_id === body.p_athlete_id)
      if (row) Object.assign(row, { send_at: body.p_at, paused_at: null })
      else rows.push({ user_id: me, athlete_id: body.p_athlete_id, send_at: body.p_at, paused_at: null, created_at: new Date().toISOString() })
      if (body.p_endpoint) t.push_devices = [...(t.push_devices ?? []).filter(item => item.endpoint !== body.p_endpoint), { endpoint: body.p_endpoint, user_id: me }]
      return { status: 200, body: reminderOf(state, me, body.p_athlete_id) }
    }
    case 'stop_training_reminder':
      t.training_reminders = (t.training_reminders ?? []).filter(item => !(item.user_id === me && item.athlete_id === body.p_athlete_id))
      return { status: 200, body: reminderOf(state, me, body.p_athlete_id) }
    // my_team_memberships (sql/82): the caller's own team_members rows, newest first, at most 100.
    case 'my_team_memberships': return { status: 200, body: myMemberships(t, me, body.p_limit ?? 50) }
    // my_team_hub (sql/92): the ten lists of /team-members and /guardian in one call. The memberships and the events to
    // come are modelled; news is what a flow puts in state.news, and the rest are empty in these flows.
    case 'my_team_hub': if (state.hubFails) return raise(500, '57014', 'canceling statement due to statement timeout')
      return { status: 200, body: {
      memberships: myMemberships(t, me, 100), entries: [], events: myEvents(t, me), child_teams: [], news: state.news ?? [], plans: [],
      notes: [], minutes: [], staff_teams: state.staffTeams ?? [], team_staff: [],
    } }
    // my_profile_home (sql/91): /profile's own data in one call, under the caller's own rows.
    case 'my_profile_home': {
      const own = (table, column = 'athlete_id') => (t[table] ?? []).filter(row => row[column] === me)
      const profile = t.profiles.find(row => row.id === me)
      const active = own('training_enrollments').filter(row => row.status === 'active')
      const firstStart = active.map(row => row.start_date).sort()[0]
      const rank = (t.player_ranks ?? []).find(row => row.player_id === me && row.sport === body.p_sport && row.season === body.p_season)
      const progress = own('athlete_progress')[0]
      return { status: 200, body: {
        profile: profile ? { full_name: profile.full_name ?? null, role: profile.role ?? null, onboarding_persona: profile.onboarding_persona ?? null } : null,
        // The public columns only: the birth date and consent time come through `private`.
        athlete: athlete ? pick(athlete, PROFILE_HOME_ATHLETE_COLUMNS) : null,
        private: athlete ? { birth_date: athlete.birth_date ?? null, guardian_consent_at: athlete.guardian_consent_at ?? null } : null,
        rank: rank ? pick(rank, ['id', 'player_name', 'position', 'ovr', 'pts']) : null,
        progress: progress ? pick(progress, ['xp_total', 'current_level']) : null,
        highlights: own('athlete_highlights').length,
        videos: own('athlete_videos').length,
        pending_guardian: own('guardian_links').filter(row => row.status === 'pending').length,
        memberships: myMemberships(t, me, 5),
        training: {
          enrollments: active.map(row => pick(row, ['id', 'program_id', 'weekdays', 'start_date', 'status', 'days_from', 'kept_dates'])),
          checkins: firstStart ? own('training_checkins').filter(row => row.session_date >= firstStart).map(row => pick(row, ['enrollment_id', 'session_date'])) : [],
        },
      } }
    }
    // record_match_result (sql/132), in short: who may, both teams confirmed, the question about a repeat, one result per
    // request id. The performances are kept as sent; ratings are not modelled. state.beforeSql132: not applied yet.
    case 'record_match_result': {
      if (state.beforeSql132) return raise(404, 'PGRST202', 'Could not find the function public.record_match_result')
      const tournament = t.tournaments.find(row => row.id === body.p_tournament_id)
      if (!tournament || !isAdmin(state, me) && tournament.organizer_id !== me) return raise(403, '42501', 'FORBIDDEN')
      const again = t.match_results.find(row => row.request_id === body.p_request_id)
      if (again) return { status: 200, body: again.id }
      const pair = [body.p_team_a_id, body.p_team_b_id]
      if (pair.some(id => t.teams.find(team => team.id === id)?.status !== 'confirmed')) return raise(400, '22023', 'INVALID_TEAMS')
      const repeat = t.match_results.filter(row => row.tournament_id === tournament.id && row.status === 'confirmed' && pair.includes(row.team_a_id) && pair.includes(row.team_b_id) && Date.parse(row.created_at) > Date.now() - 3 * 3600e3)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      if (repeat && repeat.id !== body.p_seen_result_id) return raise(400, 'P0001', 'REPEAT_MATCH')
      const result = { id: crypto.randomUUID(), request_id: body.p_request_id, tournament_id: tournament.id, team_a_id: pair[0], team_b_id: pair[1], team_a_score: body.p_team_a_score, team_b_score: body.p_team_b_score, status: 'confirmed', created_at: new Date().toISOString(), performances: body.p_performances }
      t.match_results.push(result)
      return { status: 200, body: result.id }
    }
    // save_added_team and remove_added_team (sql/133), in short: the tournament's organizer, a name once per
    // tournament, max_teams, the same id is the same team, and no removal after a result. state.beforeSql133: not applied yet.
    case 'save_added_team': case 'remove_added_team': {
      if (state.beforeSql133) return raise(404, 'PGRST202', `Could not find the function public.${name}`)
      const team = t.teams.find(row => row.id === body.p_team_id)
      const removing = name === 'remove_added_team'
      if (removing && !team) return { status: 200, body: 'already_gone' }
      const tournament = t.tournaments.find(row => row.id === (removing ? team.tournament_id : body.p_tournament_id))
      if (!isAdmin(state, me) && tournament?.organizer_id !== me || team && (team.created_by !== null || team.tournament_id !== tournament.id)) return raise(403, '42501', 'NOT_ALLOWED')
      if (removing) {
        if (t.match_results.some(row => [row.team_a_id, row.team_b_id].includes(team.id))) return raise(400, '55000', 'TEAM_HAS_RESULTS')
        t.teams = t.teams.filter(row => row !== team)
        return { status: 200, body: 'deleted' }
      }
      const entered = t.teams.filter(row => row.tournament_id === tournament.id && ['pending', 'confirmed'].includes(row.status))
      const plain = value => value.trim().replace(/\s+/g, ' ').toLowerCase()
      if (entered.some(row => row !== team && plain(row.name) === plain(body.p_name))) return raise(400, '23505', 'TEAM_NAME_TAKEN')
      if (!team && tournament.max_teams && entered.length >= tournament.max_teams) return raise(400, 'P0001', 'TOURNAMENT_FULL')
      if (team) team.name = body.p_name
      else t.teams.push({ id: body.p_team_id, name: body.p_name, tournament_id: tournament.id, status: 'confirmed', kind: 'entry', created_by: null, created_at: new Date().toISOString() })
      return { status: 200, body: body.p_team_id }
    }
    // sql/58: an age for a public profile, and for oneself.
    case 'public_athlete_age': {
      const asked = t.athlete_profiles.find(row => row.user_id === body.p_user_id), day = bangkokToday()
      if (!asked?.birth_date || !(asked.is_public || asked.user_id === me || isAdmin(state, me))) return { status: 200, body: null }
      return { status: 200, body: Number(day.slice(0, 4)) - Number(asked.birth_date.slice(0, 4)) - (day.slice(5) < asked.birth_date.slice(5) ? 1 : 0) }
    }
    // sql/144: one's own height, and which words were accepted (kept once per version). state.beforeSql144: not applied yet.
    case 'my_athlete_height': case 'accept_terms': {
      if (state.beforeSql144) return raise(404, 'PGRST202', `Could not find the function public.${name}`)
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      if (name === 'my_athlete_height') return { status: 200, body: athlete?.height_cm ?? null }
      if (!t.terms_acceptances.some(row => row.user_id === me && row.terms_version === body.p_terms && row.privacy_version === body.p_privacy)) t.terms_acceptances.push({ user_id: me, terms_version: body.p_terms, privacy_version: body.p_privacy, accepted_at: new Date().toISOString() })
      return { status: 204, body: undefined }
    }
    // Running mode V1 (sql/108): add_my_run is one run per request id, with the same limits.
    case 'add_my_run': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const young = youngRefusal(state, me); if (young) return raise(400, 'P0001', young)
      const again = t.run_logs.find(row => row.user_id === me && row.request_id === body.p_request_id)
      if (again) return { status: 200, body: again.id }
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
      if (body.p_run_date > today || body.p_run_date < '2020-01-01') return raise(400, '22023', 'RUN_DATE_INVALID')
      const m = body.p_distance_m, sec = body.p_duration_s
      if (!(m >= 100 && m <= 100000 && sec >= 60 && sec <= 86400 && sec * 1000 >= m * 150)) return raise(400, '22023', 'RUN_INVALID')
      if (t.run_logs.filter(row => row.user_id === me && row.run_date === body.p_run_date).length >= 10) return raise(400, 'P0001', 'RUN_DAY_LIMIT')
      const id = crypto.randomUUID()
      t.run_logs.push({ id, user_id: me, request_id: body.p_request_id, run_date: body.p_run_date, distance_m: m, duration_s: sec, created_at: new Date().toISOString() })
      state.writes.push('run:add')
      return { status: 200, body: id }
    }
    case 'set_my_run_goal': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const ok = (body.p_unit === 'runs' && body.p_target >= 1 && body.p_target <= 14) || (body.p_unit === 'km' && body.p_target >= 1 && body.p_target <= 300)
      if (!ok) return raise(400, '22023', 'RUN_GOAL_INVALID')
      const young = youngRefusal(state, me); if (young) return raise(400, 'P0001', young)
      t.run_goals = [...t.run_goals.filter(row => row.user_id !== me), { user_id: me, unit: body.p_unit, target: body.p_target }]
      state.writes.push('run:goal')
      return { status: 204, body: undefined }
    }
    case 'my_run_weeks': {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
      const monday = new Date(`${today}T00:00:00Z`)
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
      const weeks = Math.max(1, Math.min(Number(body.p_weeks) || 1, 53))
      return { status: 200, body: Array.from({ length: weeks }, (_, index) => {
        const start = new Date(monday); start.setUTCDate(start.getUTCDate() - 7 * index)
        const end = new Date(start); end.setUTCDate(end.getUTCDate() + 7)
        const [from, to] = [start, end].map(day => day.toISOString().slice(0, 10))
        const mine = t.run_logs.filter(row => row.user_id === me && row.run_date >= from && row.run_date < to)
        return { week_start: from, runs: mine.length, distance_m: mine.reduce((sum, row) => sum + row.distance_m, 0), duration_s: mine.reduce((sum, row) => sum + row.duration_s, 0) }
      }) }
    }
    case 'my_athlete_private':
      return { status: 200, body: athlete ? [{ birth_date: athlete.birth_date ?? null, guardian_consent_at: athlete.guardian_consent_at ?? null }] : [] }
    case 'set_my_training_goal': {
      if (!me) return raise(401, '42501', 'TRAINING_GOAL_AUTH')
      if (!['ball_control', 'strength', 'speed', 'consistency'].includes(body.p_goal)) return raise(400, '22023', 'TRAINING_GOAL_UNKNOWN')
      if (!athlete) return raise(403, '42501', 'TRAINING_GOAL_NO_ATHLETE')
      const current = t.athlete_training_goals.find(row => row.athlete_id === me && row.ended_at == null)
      if (current?.goal_key === body.p_goal) return { status: 200, body: body.p_goal }
      const stamp = new Date().toISOString()
      if (current) current.ended_at = stamp
      t.athlete_training_goals.push({ id: crypto.randomUUID(), athlete_id: me, goal_key: body.p_goal, started_at: stamp, ended_at: null })
      state.writes.push(`goal:${body.p_goal}`)
      return { status: 200, body: body.p_goal }
    }
    case 'record_my_self_test': {
      if (!me) return raise(401, '42501', 'SELF_TEST_AUTH')
      const range = SELF_TEST_RANGES[body.p_test]
      if (!range) return raise(400, '22023', 'SELF_TEST_UNKNOWN')
      if (!Number.isInteger(body.p_value) || body.p_value < range[0] || body.p_value > range[1]) return raise(400, '22023', 'SELF_TEST_VALUE')
      if (!athlete) return raise(403, '42501', 'SELF_TEST_NO_ATHLETE')
      const young = youngRefusal(state, me); if (young) return raise(400, 'P0001', young)
      if (body.p_test === 'long_jump' && (!athlete.birth_date || athlete.birth_date > yearsBefore(today, 12))) return raise(403, '42501', 'SELF_TEST_AGE')
      const row = t.athlete_self_tests.find(item => item.athlete_id === me && item.test_key === body.p_test && item.test_date === today)
      if (row) row.value = body.p_value
      else t.athlete_self_tests.push({ id: crypto.randomUUID(), athlete_id: me, test_key: body.p_test, value: body.p_value, test_date: today })
      state.writes.push(`self_test:${body.p_test}=${body.p_value}`)
      return { status: 200, body: today }
    }
    case 'delete_my_self_test': {
      if (!me) return raise(401, '42501', 'SELF_TEST_AUTH')
      if (!SELF_TEST_RANGES[body.p_test] || !body.p_date) return raise(400, '22023', 'SELF_TEST_UNKNOWN')
      const before = t.athlete_self_tests.length
      t.athlete_self_tests = t.athlete_self_tests.filter(item => !(item.athlete_id === me && item.test_key === body.p_test && item.test_date === body.p_date))
      state.writes.push(`delete_self_test:${body.p_test}`)
      return { status: 200, body: before - t.athlete_self_tests.length }
    }
    // The coach's own team (sql/78 create_my_team, sql/79 delete_my_team, sql/83 join links and
    // requests, sql/75-76 staff and roster reads). Notifications are not modelled.
    case 'create_my_team': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const name = String(body.p_name ?? '').trim().replace(/\s+/g, ' ')
      if (!body.p_team_id) return raise(400, '22023', 'INVALID_TEAM')
      if (name.length < 2 || name.length > 80) return raise(400, '22023', 'INVALID_TEAM_NAME')
      const existing = t.teams.find(row => row.id === body.p_team_id)
      if (existing) return existing.created_by === me ? { status: 200, body: existing.id } : raise(403, '42501', 'NOT_ALLOWED')
      const profile = t.profiles.find(row => row.id === me)
      if (!['organizer', 'admin'].includes(profile?.role) && profile?.onboarding_persona !== 'coach_organizer') return raise(403, '42501', 'COACH_ORGANIZER_REQUIRED')
      if (t.teams.filter(row => row.created_by === me && row.kind === 'club').length >= 20) return raise(400, '22023', 'TOO_MANY_TEAMS')
      t.teams.push({ id: body.p_team_id, name, members: '', tournament_id: null, created_by: me, status: 'draft', kind: 'club', created_at: new Date().toISOString(), tournaments: null })
      state.writes.push('team:create')
      return { status: 200, body: body.p_team_id }
    }
    case 'my_team_join_link': case 'update_team_join_link': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const team = t.teams.find(row => row.id === body.p_team_id)
      if (!team || team.created_by !== me) return raise(403, '42501', 'NOT_ALLOWED')
      if (team.kind !== 'club') return raise(400, '22023', 'NOT_CLUB_TEAM')
      const newToken = () => crypto.randomUUID().replace(/-/g, '')
      let link = t.team_join_links.find(row => row.team_id === team.id)
      if (!link) { link = { team_id: team.id, token: newToken(), open: true }; t.team_join_links.push(link) }
      if (name === 'update_team_join_link') {
        if (body.p_rotate) link.token = newToken()
        if (typeof body.p_open === 'boolean') link.open = body.p_open
      }
      return { status: 200, body: [{ token: link.token, open: link.open }] }
    }
    case 'team_join_preview': {
      const link = /^[0-9a-f]{32}$/.test(String(body.p_token ?? '')) ? t.team_join_links.find(row => row.token === body.p_token) : null
      const team = link && t.teams.find(row => row.id === link.team_id)
      if (!team) return { status: 200, body: [] }
      const coach = t.profiles.find(row => row.id === team.created_by)
      return { status: 200, body: [{ team_name: team.name, coach_name: coach?.full_name ?? null, province: coach?.province ?? null, open: link.open }] }
    }
    case 'request_to_join_team': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const link = /^[0-9a-f]{32}$/.test(String(body.p_token ?? '')) ? t.team_join_links.find(row => row.token === body.p_token) : null
      if (!link) return raise(400, '22023', 'LINK_NOT_FOUND')
      const team = t.teams.find(row => row.id === link.team_id)
      if (!link.open) return raise(409, '55000', 'LINK_CLOSED')
      if (team.created_by === me) return raise(400, '22023', 'OWN_TEAM')
      if (team.status !== 'draft') return raise(409, '55000', 'ROSTER_LOCKED')
      if (!athlete) return raise(400, '22023', 'ATHLETE_PROFILE_REQUIRED')
      if (!String(athlete.display_name ?? '').trim()) return raise(400, '22023', 'ATHLETE_NAME_REQUIRED')
      const member = t.team_members.find(row => row.team_id === team.id && row.athlete_id === me)
      if (member?.status === 'accepted') return { status: 200, body: 'already_member' }
      if (t.team_join_requests.some(row => row.team_id === team.id && row.athlete_id === me && row.status === 'pending')) return { status: 200, body: 'already_requested' }
      const missing = teamAgeGate(t, me)
      if (missing) return raise(400, 'P0001', missing)
      t.team_join_requests.push({ id: crypto.randomUUID(), team_id: team.id, athlete_id: me, status: 'pending', created_at: new Date().toISOString() })
      state.writes.push('join:request')
      return { status: 200, body: 'requested' }
    }
    // sql/70 and sql/71, in short. The caller's rights are the functions' own; the bell of a reminder is not modelled.
    // save_team_event and cancel_team_event (sql/75), and the bells of sql/140 in short: one per session and person.
    case 'save_team_event': case 'cancel_team_event': {
      const old = t.team_events.find(row => row.id === body.p_event_id), teamId = old?.team_id ?? body.p_team_id, team = t.teams.find(row => row.id === teamId)
      if (!me || team?.created_by !== me) return raise(403, '42501', 'NOT_ALLOWED')
      const cancels = name === 'cancel_team_event', tells = cancels ? !old.cancelled_at : !old
      const event = old ?? { id: body.p_event_id, team_id: teamId, note: null, cancelled_at: null, reminded_at: null }
      if (cancels) event.cancelled_at ??= new Date().toISOString()
      else Object.assign(event, { kind: body.p_kind, title: body.p_title, starts_at: new Date(body.p_starts_at).toISOString(), location: body.p_location })
      if (!old) t.team_events.push(event)
      state.writes.push(cancels ? 'event:cancel' : 'event:save')
      if (tells && event.starts_at > new Date().toISOString()) {
        const athletes = t.team_members.filter(row => row.team_id === teamId && row.status === 'accepted').map(row => row.athlete_id)
        const guardians = t.guardian_links.filter(row => athletes.includes(row.athlete_id) && row.status === 'accepted' && row.consent_at).map(row => row.guardian_id)
        const source = user => `team_event:${event.id}:${user}`, people = [...new Set([...athletes, ...guardians])]
        t.notifications = [...t.notifications.filter(row => !people.some(user => row.source_key === source(user))), ...people.map(user_id => ({
          id: crypto.randomUUID(), user_id, source_key: source(user_id), notification_type: cancels ? 'team_event_cancelled' : 'team_event_new', title: `ทีม ${team.name} ${cancels ? 'ยกเลิกนัด' : 'มีนัดใหม่'}: ${event.title}`,
          body: [cancels && 'ไม่ต้องไปแล้ว', event.location, !cancels && 'กดตอบว่ามาได้ไหม'].filter(Boolean).join(' · '), href: (athletes.includes(user_id) ? '/team-members' : '/guardian') + (cancels ? '' : '#me-events'), read_at: null, created_at: new Date().toISOString(),
        }))]
      }
      return { status: 200, body: event.id }
    }
    case 'respond_team_event': case 'remind_team_event': case 'set_team_attendance': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const event = t.team_events.find(row => row.id === body.p_event_id), members = t.team_members.filter(row => row.team_id === event?.team_id && row.status === 'accepted')
      const open = event && !event.cancelled_at && event.starts_at > new Date().toISOString()
      if (name === 'respond_team_event') {
        const mine = body.p_athlete_id === me || t.guardian_links.some(row => row.guardian_id === me && row.athlete_id === body.p_athlete_id && row.status === 'accepted' && row.consent_at)
        if (!mine || !members.some(row => row.athlete_id === body.p_athlete_id)) return raise(403, '42501', 'NOT_ALLOWED')
        if (!open) return raise(400, '55000', 'EVENT_CLOSED')
        t.team_event_responses = [...t.team_event_responses.filter(row => row.event_id !== event.id || row.athlete_id !== body.p_athlete_id), { event_id: event.id, athlete_id: body.p_athlete_id, answer: body.p_answer, responded_by: me }]
        state.writes.push('event:respond')
        return { status: 200, body: event.id }
      }
      if (!t.teams.some(row => row.id === event?.team_id && row.created_by === me)) return raise(403, '42501', 'NOT_ALLOWED')
      if (name === 'set_team_attendance') {
        t.team_event_attendance = [...t.team_event_attendance.filter(row => row.event_id !== event.id), ...members.map(row => ({ event_id: event.id, athlete_id: row.athlete_id, present: body.p_present.includes(row.athlete_id) }))]
        return { status: 200, body: members.length }
      }
      if (!open) return raise(400, '55000', 'EVENT_CLOSED')
      if (event.reminded_at && Date.parse(event.reminded_at) > Date.now() - 6 * 3600e3) return raise(400, '55000', 'REMINDED_RECENTLY')
      event.reminded_at = new Date().toISOString()
      state.writes.push('event:remind')
      return { status: 200, body: members.filter(row => !t.team_event_responses.some(item => item.event_id === event.id && item.athlete_id === row.athlete_id)).length }
    }
    case 'team_join_requests_for': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      if (!t.teams.some(row => row.id === body.p_team_id && row.created_by === me)) return raise(403, '42501', 'NOT_ALLOWED')
      return { status: 200, body: t.team_join_requests.filter(row => row.team_id === body.p_team_id && row.status === 'pending').map(row => {
        const profile = t.athlete_profiles.find(item => item.user_id === row.athlete_id)
        return { request_id: row.id, display_name: profile?.display_name ?? null, athlete_position: profile?.position ?? null, birth_year: profile?.birth_date ? Number(profile.birth_date.slice(0, 4)) : null, created_at: row.created_at }
      }) }
    }
    case 'decide_join_request': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      if (typeof body.p_accept !== 'boolean') return raise(400, '22023', 'INVALID_DECISION')
      const request = t.team_join_requests.find(row => row.id === body.p_request_id)
      if (!request) return raise(400, '22023', 'REQUEST_NOT_FOUND')
      const team = t.teams.find(row => row.id === request.team_id)
      if (team?.created_by !== me) return raise(403, '42501', 'NOT_ALLOWED')
      if (request.status !== 'pending') return { status: 200, body: request.status }
      if (body.p_accept) {
        if (team.status !== 'draft') return raise(409, '55000', 'ROSTER_LOCKED')
        if (teamAgeGate(t, request.athlete_id)) return raise(400, 'P0001', 'TEAM_ATHLETE_NOT_READY')
        const member = t.team_members.find(row => row.team_id === team.id && row.athlete_id === request.athlete_id)
        if (member) member.status = 'accepted'
        else t.team_members.push({ id: crypto.randomUUID(), team_id: team.id, athlete_id: request.athlete_id, invited_by: me, status: 'accepted', invited_at: new Date().toISOString(), created_at: new Date().toISOString(), responded_at: new Date().toISOString() })
      }
      request.status = body.p_accept ? 'accepted' : 'declined'
      state.writes.push(`join:${request.status}`)
      return { status: 200, body: request.status }
    }
    case 'delete_my_team': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const team = t.teams.find(row => row.id === body.p_team_id)
      if (!team) return { status: 200, body: 'already_gone' }
      if (team.created_by !== me) return raise(403, '42501', 'NOT_ALLOWED')
      if (team.status !== 'draft') return raise(409, '55000', 'TEAM_SUBMITTED')
      const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ')
      if (clean(body.p_confirm_name) !== clean(team.name)) return raise(400, '22023', 'TEAM_NAME_MISMATCH')
      for (const table of ['team_members', 'team_join_links', 'team_join_requests', 'team_staff']) t[table] = t[table].filter(row => row.team_id !== team.id)
      t.teams = t.teams.filter(row => row.id !== team.id)
      state.writes.push('team:delete')
      return { status: 200, body: 'deleted' }
    }
    // Entering a tournament (sql/20, sql/99 for submit): the rules the registration flow can meet.
    case 'public_tournament_organizers': return { status: 200, body: [] }
    // confirm_payment_safely (sql/103, after sql/102 and sql/production-hardening.sql): an organizer of the payment's tournament
    // or an admin confirms the payment and its team together; a second call changes nothing.
    case 'confirm_payment_safely': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const role = t.profiles.find(row => row.id === me)?.role
      if (!['organizer', 'admin'].includes(role)) return raise(403, '42501', 'FORBIDDEN')
      const payment = t.payments.find(row => row.id === body.p_payment_id)
      if (!payment) return raise(404, 'P0002', 'PAYMENT_NOT_FOUND')
      const organizer = t.tournaments.find(row => row.id === payment.tournament_id)?.organizer_id
      if (role !== 'admin' && organizer !== me) return raise(403, '42501', 'FORBIDDEN')
      // sql/103: only with a slip. sql/102: only a waiting team (or one already confirmed), except
      // for an admin, whose confirmation leaves the team as it is.
      if (!String(payment.slip_url ?? '').trim()) return raise(400, 'P0001', 'SLIP_REQUIRED')
      // sql/105: a rejected slip is final, except for an admin.
      if (role !== 'admin' && payment.status === 'rejected') return raise(400, 'P0001', 'PAYMENT_REJECTED')
      const team = t.teams.find(row => row.id === payment.team_id)
      if (role !== 'admin' && !['pending', 'confirmed'].includes(team?.status)) return raise(400, 'P0001', 'TEAM_NOT_PENDING')
      if (payment.status !== 'confirmed') { payment.status = 'confirmed'; state.writes.push('payment:confirm') }
      if (team?.status === 'pending') { team.status = 'confirmed'; state.writes.push('team:confirm') }
      return { status: 204, body: undefined }
    }
    // reject_payment_safely (sql/105): the organizer of the payment's tournament (or an admin) rejects
    // a waiting slip of a waiting team with a 1-200 character reason; the team keeps waiting.
    case 'reject_payment_safely': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const role = t.profiles.find(row => row.id === me)?.role
      if (!['organizer', 'admin'].includes(role)) return raise(403, '42501', 'FORBIDDEN')
      const reason = String(body.p_reason ?? '').trim()
      if (reason.length < 1 || reason.length > 200) return raise(400, 'P0001', 'REJECTION_REASON_REQUIRED')
      const payment = t.payments.find(row => row.id === body.p_payment_id)
      if (!payment) return raise(404, 'P0002', 'PAYMENT_NOT_FOUND')
      const organizer = t.tournaments.find(row => row.id === payment.tournament_id)?.organizer_id
      if (role !== 'admin' && organizer !== me) return raise(403, '42501', 'FORBIDDEN')
      if (payment.status !== 'pending') return raise(400, 'P0001', 'PAYMENT_NOT_PENDING')
      const team = t.teams.find(row => row.id === payment.team_id)
      if (role !== 'admin' && team?.status !== 'pending') return raise(400, 'P0001', 'TEAM_NOT_PENDING')
      Object.assign(payment, { status: 'rejected', rejection_reason: reason, rejected_at: new Date().toISOString() })
      state.writes.push('payment:reject')
      return { status: 204, body: undefined }
    }
    case 'create_tournament_team_safely': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const name = String(body.p_name ?? '').trim()
      if (name.length < 2 || name.length > 80) return raise(400, '22023', 'INVALID_TEAM_NAME')
      const profile = t.profiles.find(row => row.id === me)
      if (!['organizer', 'admin'].includes(profile?.role) && profile?.onboarding_persona !== 'coach_organizer') return raise(403, '42501', 'COACH_ORGANIZER_REQUIRED')
      const tournament = t.tournaments.find(row => row.id === body.p_tournament_id)
      if (!tournament) return raise(400, 'P0001', 'TOURNAMENT_NOT_FOUND')
      if (tournament.status !== 'open') return raise(400, 'P0001', 'TOURNAMENT_CLOSED')
      if (t.teams.some(row => row.tournament_id === tournament.id && row.created_by === me)) return raise(409, '23505', 'ALREADY_HAS_TEAM_FOR_TOURNAMENT')
      const id = crypto.randomUUID()
      // The embedded tournaments object stands in for PostgREST's embedding (/team-members reads it).
      t.teams.push({ id, name, members: '', tournament_id: tournament.id, created_by: me, status: 'draft', kind: 'entry', created_at: new Date().toISOString(), tournaments: { name: tournament.name, fee: tournament.fee, location: tournament.location ?? null, promptpay: tournament.promptpay ?? null, status: tournament.status } })
      state.writes.push('team:create-entry')
      return { status: 200, body: id }
    }
    case 'invite_team_member': {
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const team = t.teams.find(row => row.id === body.p_team_id)
      if (!team) return raise(400, 'P0001', 'TEAM_NOT_FOUND')
      const organizer = t.tournaments.find(row => row.id === team.tournament_id)?.organizer_id
      if (!(team.created_by === me || (organizer != null && organizer === me))) return raise(400, 'P0001', 'NOT_ALLOWED')
      if (team.status !== 'draft') return raise(400, 'P0001', 'ROSTER_LOCKED')
      const invitee = Object.values(state.users).find(user => user.email.toLowerCase() === String(body.p_email ?? '').trim().toLowerCase())
      if (!invitee) return raise(400, 'P0001', 'USER_NOT_FOUND')
      if (invitee.id === me) return raise(400, 'P0001', 'CANNOT_INVITE_SELF')
      if (!t.athlete_profiles.some(row => row.user_id === invitee.id)) return raise(400, 'P0001', 'ATHLETE_PROFILE_REQUIRED')
      if (t.team_members.some(row => row.athlete_id === invitee.id && row.team_id !== team.id && ['pending', 'accepted'].includes(row.status) && t.teams.find(other => other.id === row.team_id)?.tournament_id === team.tournament_id)) return raise(400, 'P0001', 'ATHLETE_ALREADY_ON_TOURNAMENT_ROSTER')
      const embedded = { id: team.id, name: team.name, status: team.status, tournaments: team.tournaments ? { name: team.tournaments.name, location: team.tournaments.location } : null }
      let member = t.team_members.find(row => row.team_id === team.id && row.athlete_id === invitee.id)
      if (member) Object.assign(member, { status: 'pending', invited_by: me, invited_at: new Date().toISOString(), responded_at: null })
      else {
        member = { id: crypto.randomUUID(), team_id: team.id, athlete_id: invitee.id, invited_by: me, status: 'pending', invited_at: new Date().toISOString(), created_at: new Date().toISOString(), responded_at: null, teams: embedded }
        t.team_members.push(member)
      }
      state.writes.push('team:invite')
      return { status: 200, body: member.id }
    }
    case 'respond_team_invite': {
      if (!['accepted', 'declined'].includes(body.p_status)) return raise(400, 'P0001', 'INVALID_STATUS')
      const member = t.team_members.find(row => row.id === body.p_member_id && row.athlete_id === me && row.status === 'pending')
      if (!member) return raise(400, 'P0001', 'INVITE_NOT_FOUND')
      const missing = body.p_status === 'accepted' ? teamAgeGate(t, me) : null
      if (missing) return raise(400, 'P0001', missing)
      Object.assign(member, { status: body.p_status, responded_at: new Date().toISOString() })
      state.writes.push(`team:invite-${body.p_status}`)
      return { status: 200, body: null }
    }
    case 'submit_tournament_team_safely': {
      // sql/99: a null in the permission check is a refusal, checked before anything about the team.
      if (!me) return raise(401, '42501', 'AUTH_REQUIRED')
      const team = t.teams.find(row => row.id === body.p_team_id)
      if (!team) return raise(400, 'P0001', 'TEAM_NOT_FOUND')
      const tournament = t.tournaments.find(row => row.id === team.tournament_id)
      const admin = t.profiles.find(row => row.id === me)?.role === 'admin'
      if (!(team.created_by === me || (tournament?.organizer_id != null && tournament.organizer_id === me) || admin)) return raise(403, '42501', 'NOT_ALLOWED')
      if (!tournament) return raise(400, 'P0001', 'TOURNAMENT_NOT_FOUND')
      if (team.status !== 'draft') return raise(400, 'P0001', 'TEAM_NOT_DRAFT')
      if (tournament.status !== 'open') return raise(400, 'P0001', 'TOURNAMENT_CLOSED')
      if (!t.team_members.some(row => row.team_id === team.id && row.status === 'accepted')) return raise(400, 'P0001', 'ACCEPTED_ROSTER_REQUIRED')
      if (tournament.max_teams != null && t.teams.filter(row => row.tournament_id === tournament.id && ['pending', 'confirmed'].includes(row.status)).length >= tournament.max_teams) return raise(400, 'P0001', 'TOURNAMENT_FULL')
      team.status = 'pending'
      for (const row of t.team_members) if (row.team_id === team.id && row.teams) row.teams.status = 'pending'
      state.writes.push('team:submit')
      return { status: 200, body: null }
    }
    case 'team_for_staff': {
      const team = t.teams.find(row => row.id === body.p_team_id)
      const staff = team && (team.created_by === me || t.team_staff.some(row => row.team_id === team.id && row.user_id === me && row.status === 'accepted'))
      return { status: 200, body: staff ? [{ id: team.id, name: team.name, tournament_id: team.tournament_id, tournament_name: null, start_date: null, is_head: team.created_by === me }] : [] }
    }
    case 'team_staff_list': {
      const team = t.teams.find(row => row.id === body.p_team_id)
      if (!team || team.created_by !== me) return { status: 200, body: [] }
      const head = t.profiles.find(row => row.id === team.created_by)
      return { status: 200, body: [{ id: null, user_id: team.created_by, name: head?.full_name ?? '', email: null, status: 'accepted', is_head: true, is_me: true }] }
    }
    case 'team_roster_names': {
      const ids = Array.isArray(body.p_team_ids) ? body.p_team_ids : []
      return { status: 200, body: t.team_members.filter(row => ids.includes(row.team_id) && ['pending', 'accepted'].includes(row.status) && t.teams.find(team => team.id === row.team_id)?.created_by === me).map(row => {
        const profile = t.athlete_profiles.find(item => item.user_id === row.athlete_id)
        return { team_id: row.team_id, athlete_id: row.athlete_id, display_name: profile?.display_name ?? null, position: profile?.position ?? null }
      }) }
    }
    // Lists the team pages read that are empty in these flows (no events, news, plans, notes,
    // minutes, staff or tournament entries). Each one's own rules are not modelled.
    case 'my_entry_rosters': case 'my_upcoming_team_events': case 'my_children_team_memberships':
    case 'my_team_announcements': case 'my_team_training_plans': case 'my_coach_notes':
    case 'my_match_minutes': case 'my_staff_teams': case 'my_team_staff':
      return { status: 200, body: [] }
    default:
      state.unknown.push(`rpc ${name}`)
      return raise(501, 'E2E_UNKNOWN', `the test double has no function ${name}`)
  }
}

// The signed-in user named by the request's bearer token (the JWT's sub), or null.
function caller(state, req) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '')
  try {
    const sub = JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString()).sub
    return state.users[sub] ? sub : null
  } catch {
    return null
  }
}

export function startMock(state, port = 54399) {
  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...headers })
    res.end(body === undefined ? undefined : JSON.stringify(body))
  }
  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' })
      return res.end()
    }
    // E2E_MOCK_DELAY_MS: answer every request that much later, as a database across a network would,
    // so a page's reads made one after another show up as separate rounds (T59 request counts).
    if (MOCK_DELAY_MS) await new Promise(resolve => setTimeout(resolve, MOCK_DELAY_MS))
    const url = new URL(req.url, 'http://mock')
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const bytes = Buffer.concat(chunks)
    // A signed URL for a slip (supabase-js createSignedUrl), under slips_read_owner_organizer_admin
    // (sql/142): the uploader (name prefix), an admin, or the organizer of the
    // tournament a payment with that slip belongs to. Storage answers a refusal with HTTP 400.
    if (req.method === 'POST' && url.pathname.startsWith('/storage/v1/object/sign/')) {
      const me = caller(state, req)
      const [bucket, ...rest] = url.pathname.slice('/storage/v1/object/sign/'.length).split('/')
      const path = decodeURIComponent(rest.join('/'))
      state.trace.push([Date.now(), fromBrowser(req) ? 'mock-b' : 'mock', req.method, `storage sign ${bucket}/${path}`])
      if (bucket !== 'slips') { state.unknown.push(`storage sign ${bucket}`); return send(res, 501, { message: `the test double has no bucket ${bucket}` }) }
      const file = state.storage.find(item => item.bucket === bucket && item.path === path)
      const organizes = state.tables.payments.some(payment => payment.slip_url === path
        && state.tables.tournaments.some(tournament => tournament.id === payment.tournament_id && tournament.organizer_id === me))
      if (!me || !file || !(path.split('_')[0] === me || isAdmin(state, me) || organizes)) return send(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' })
      const token = crypto.randomUUID()
      // The lifetime the app asked for, kept as sent, so a flow can check it (AGENTS.md rule 6: 60 s).
      const expiresIn = JSON.parse(bytes.toString() || '{}').expiresIn ?? null
      state.signedUrls.push({ token, bucket, path, expiresIn, expiresAt: Date.now() + Number(expiresIn) * 1000, by: me })
      return send(res, 200, { signedURL: `/object/sign/${bucket}/${encodeURIComponent(path)}?token=${token}` })
    }
    // The signed URL itself, as the browser opens it: the file while the token lives, else 400.
    if (req.method === 'GET' && url.pathname.startsWith('/storage/v1/object/sign/')) {
      const [bucket, ...rest] = url.pathname.slice('/storage/v1/object/sign/'.length).split('/')
      const path = decodeURIComponent(rest.join('/'))
      state.trace.push([Date.now(), fromBrowser(req) ? 'mock-b' : 'mock', req.method, `storage get ${bucket}/${path}`])
      const signed = state.signedUrls.find(item => item.token === url.searchParams.get('token') && item.bucket === bucket && item.path === path)
      const file = state.storage.find(item => item.bucket === bucket && item.path === path)
      if (!signed || signed.expiresAt < Date.now() || !file) return send(res, 400, { statusCode: '400', error: 'InvalidJWT', message: 'invalid signature' })
      res.writeHead(200, { 'content-type': file.contentType ?? 'application/octet-stream', 'access-control-allow-origin': '*' })
      return res.end(file.bytes)
    }
    // A slip upload (supabase-js storage.upload): only the private slips bucket, signed in, no
    // overwrite, under the bucket's owner rule. The file keeps its bytes, type and owner; it is served
    // only through a signed URL (above), and the bucket being private (public = false) is not modelled.
    if (req.method === 'POST' && url.pathname.startsWith('/storage/v1/object/')) {
      const me = caller(state, req)
      const [bucket, ...rest] = url.pathname.slice('/storage/v1/object/'.length).split('/')
      const path = decodeURIComponent(rest.join('/'))
      state.trace.push([Date.now(), fromBrowser(req) ? 'mock-b' : 'mock', req.method, `storage ${bucket}/${path}`])
      if (bucket !== 'slips') { state.unknown.push(`storage ${bucket}`); return send(res, 501, { message: `the test double has no bucket ${bucket}` }) }
      // slips_insert_own_team (sql/142): signed in, under the caller's own id, for a team of theirs that is waiting
      // to pay, and a name as the payment route writes it. Storage answers a policy refusal with HTTP 400 and statusCode 403.
      const [payer, teamId] = path.split('_')
      const own = state.tables.teams.some(team => team.id === teamId && team.created_by === me && team.status === 'pending')
      if (!me || payer !== me || !own || !/^[^_]+_[^_]+_\d{13}\.(jpg|png|webp)$/.test(path)) return send(res, 400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' })
      if (state.storage.some(file => file.bucket === bucket && file.path === path)) return send(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' })
      state.storage.push({ bucket, path, contentType: req.headers['content-type'] ?? null, size: bytes.length, owner: me, bytes })
      state.writes.push('storage:slips')
      return send(res, 200, { Key: `${bucket}/${path}`, Id: crypto.randomUUID() })
    }
    const raw = bytes.toString()
    const body = raw ? JSON.parse(raw) : {}
    const me = caller(state, req)
    state.trace.push([Date.now(), fromBrowser(req) ? 'mock-b' : 'mock', req.method, url.pathname.replace('/rest/v1/', '') + (url.search ? '?' + decodeURIComponent(url.search.slice(1)).slice(0, 80) : '')])
    if (url.pathname === '/auth/v1/logout') return send(res, 204, null)
    if (url.pathname === '/auth/v1/user') return me ? send(res, 200, state.users[me]) : send(res, 401, { message: 'invalid token' })
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const result = rpc(state, me, url.pathname.slice('/rest/v1/rpc/'.length), body)
      return send(res, result.status, result.body)
    }
    if (!url.pathname.startsWith('/rest/v1/')) {
      state.unknown.push(`${req.method} ${url.pathname}`)
      return send(res, 501, { message: 'not in the test double' })
    }
    const table = url.pathname.slice('/rest/v1/'.length)
    const single = (req.headers.accept || '').includes('vnd.pgrst.object')
    if (!TABLES.includes(table)) {
      if (req.method !== 'GET' && req.method !== 'HEAD' || !EMPTY_BY_DESIGN.has(table)) {
        state.unknown.push(`${req.method} ${table}`)
        return send(res, 501, { code: 'E2E_UNKNOWN', message: `the test double has no table ${table}` })
      }
      if (req.method === 'HEAD') { res.writeHead(200, { 'content-range': '*/0', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }); return res.end() }
      return single ? send(res, 406, { code: 'PGRST116', message: 'no rows' }) : send(res, 200, [], { 'content-range': '*/0' })
    }
    const bad = unsupported(url.searchParams)
    if (bad.length) {
      state.unknown.push(`filter ${table}: ${bad.join(', ')}`)
      return send(res, 501, { code: 'E2E_UNKNOWN', message: `the test double cannot apply ${bad.join(', ')}` })
    }
    const rows = state.tables[table]
    // Tournaments are seeded by a flow; the app never writes one in these flows, so a write fails the run.
    if (READ_ONLY.has(table) && !['GET', 'HEAD'].includes(req.method)) {
      state.unknown.push(`${req.method} ${table}`)
      return send(res, 501, { code: 'E2E_UNKNOWN', message: `the test double does not write ${table}` })
    }
    if (req.method === 'POST') {
      const items = (Array.isArray(body) ? body : [body]).map(item => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...(table === 'training_enrollments' ? { status: 'active' } : {}), ...item }))
      // payment_rules_guard (sql/103): a new payment carries a slip, for anyone but an admin.
      if (table === 'payments' && !isAdmin(state, me) && items.some(item => !String(item.slip_url ?? '').trim())) {
        return send(res, 400, { code: 'P0001', message: 'SLIP_REQUIRED' })
      }
      // payment_rules_guard (sql/104): the slip is an object its payer uploaded to slips, and the
      // amount and PromptPay are the tournament's.
      if (table === 'payments' && !isAdmin(state, me)) {
        for (const item of items) {
          const uploaded = String(item.slip_url ?? '').split('_')[0] === item.user_id && state.storage.some(file => file.bucket === 'slips' && file.path === item.slip_url)
          if (!uploaded) return send(res, 400, { code: 'P0001', message: 'SLIP_NOT_UPLOADED' })
          const tournament = state.tables.tournaments.find(row => row.id === item.tournament_id)
          if (Number(item.amount) !== Number(tournament?.fee ?? 0) || String(item.promptpay ?? '') !== String(tournament?.promptpay ?? '')) {
            return send(res, 400, { code: 'P0001', message: 'PAYMENT_AMOUNT_MISMATCH' })
          }
        }
      }
      // sql/20 payment_team_pending_guard: a payment only for a team that has been submitted.
      if (table === 'payments' && items.some(item => state.tables.teams.find(team => team.id === item.team_id)?.status !== 'pending')) {
        return send(res, 403, { code: '42501', message: 'TEAM_NOT_READY_FOR_PAYMENT' })
      }
      // sql/127: a programme needs a birth date and, under 11, an accepted guardian link.
      if (table === 'training_enrollments') {
        const born = state.tables.athlete_profiles.find(row => row.user_id === me)?.birth_date
        const eleven = new Date(); eleven.setFullYear(eleven.getFullYear() - 11)
        if (!born) return send(res, 400, { code: 'P0001', message: 'TRAINING_BIRTH_DATE_REQUIRED' })
        if (born > eleven.toISOString().slice(0, 10) && !state.tables.guardian_links.some(row => row.athlete_id === me && row.status === 'accepted')) {
          return send(res, 400, { code: 'P0001', message: 'TRAINING_GUARDIAN_REQUIRED' })
        }
        // sql/63: three running programmes at most.
        if (rows.filter(row => row.athlete_id === me && row.status === 'active').length >= 3) return send(res, 400, { code: 'P0001', message: 'TRAINING_ACTIVE_LIMIT' })
      }
      // sql/144 and sql/138: how hard it felt is kept from 20, and once a version of the consents is on, with the consent.
      if (table === 'training_checkins') for (const item of items) if (!mayKeepHealth(state, item.athlete_id)) item.effort = null
      const unique = UNIQUE[table]
      for (const item of items) {
        const inIndex = row => !unique.where || unique.where(row)
        if (unique && inIndex(item) && rows.some(row => inIndex(row) && unique.keys.every(key => row[key] === item[key]))) {
          state.writes.push(`conflict:${table}`)
          return send(res, 409, { code: '23505', message: 'duplicate key value violates unique constraint' })
        }
      }
      state.tables[table] = [...rows, ...items]
      state.writes.push(`insert:${table}`)
      const wantRows = (req.headers.prefer || '').includes('return=representation')
      return send(res, 201, wantRows ? (single ? items[0] : items) : undefined)
    }
    if (req.method === 'PATCH') {
      let { rows: hit } = query(rows, url.searchParams)
      // teams_update_organizer_admin: only an admin or the organizer of the team's tournament
      // changes a team; other rows are left out silently, as RLS does.
      if (table === 'teams') hit = hit.filter(row => isAdmin(state, me) || state.tables.tournaments.some(tournament => tournament.id === row.tournament_id && tournament.organizer_id === me))
      // payment_rules_guard (sql/104): a payment's other fields do not change after it is made.
      if (table === 'payments' && !isAdmin(state, me) && hit.some(row => Object.entries(body).some(([key, value]) => key !== 'status' && row[key] !== value))) {
        return send(res, 400, { code: 'P0001', message: 'PAYMENT_LOCKED' })
      }
      // payment_rules_guard (sql/103): a payment's status changes only inside confirm_payment_safely.
      if (table === 'payments' && 'status' in body && !isAdmin(state, me) && hit.some(row => row.status !== body.status)) {
        return send(res, 400, { code: 'P0001', message: 'PAYMENT_STATUS_LOCKED' })
      }
      // team_status_transition_guard (sql/102): the whole update fails on the first row it refuses.
      if (table === 'teams' && 'status' in body) {
        for (const row of hit) {
          const refused = teamStatusRefusal(state, me, row, body.status)
          if (refused) return send(res, 400, { code: 'P0001', message: refused })
        }
      }
      // training_enrollments_limit (sql/63) stamps each change of status.
      const stamp = table === 'training_enrollments' && 'status' in body ? { updated_at: new Date().toISOString() } : {}
      // athlete_profiles_purpose_consent (sql/138): a height needs the consent, and so does a child's public profile. From 20
      // opening and closing one's own profile is the consent, and is recorded.
      if (table === 'athlete_profiles' && state.consentVersion) for (const row of hit) {
        const was = row.is_public
        if (body.is_public && !isAdult(state, row.user_id) && !consented(state, row.user_id, 'public')) return send(res, 400, { code: 'P0001', message: 'PUBLIC_REQUIRES_CONSENT' })
        if (!('is_public' in body) || !isAdult(state, row.user_id) || body.is_public === was) continue
        if (body.is_public) giveConsent(state, row.user_id, me, 'public')
        else takeBack(state, item => item.athlete_id === row.user_id && item.purpose === 'public')
      }
      for (const row of hit) Object.assign(row, body, stamp)
      // athlete_profiles_young_health and _settle (sql/144): no height without it, and a birth date changed to under 20 takes the rest.
      if (table === 'athlete_profiles') for (const row of hit) {
        if (!mayKeepHealth(state, row.user_id)) row.height_cm = null
        if (!('birth_date' in body) || isAdult(state, row.user_id)) continue
        for (const [name, key] of [['run_logs', 'user_id'], ['run_goals', 'user_id'], ['athlete_self_tests', 'athlete_id']]) state.tables[name] = state.tables[name].filter(item => item[key] !== row.user_id)
        if (!state.consentVersion) for (const item of state.tables.training_checkins) if (item.athlete_id === row.user_id) item.effort = null
      }
      state.writes.push(`update:${table}`)
      return send(res, 200, hit)
    }
    if (req.method === 'DELETE') {
      const { rows: hit } = query(rows, url.searchParams)
      state.tables[table] = rows.filter(row => !hit.includes(row))
      state.writes.push(`delete:${table}`)
      return send(res, 200, hit)
    }
    const { total, rows: page } = query(withEmbeds(state, table, readable(state, me, table, rows), url.searchParams.get('select') ?? ''), url.searchParams)
    const range = `0-${Math.max(0, page.length - 1)}/${total}`
    if (req.method === 'HEAD') { res.writeHead(200, { 'content-range': range, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }); return res.end() }
    if (single) return page.length ? send(res, 200, page[0]) : send(res, 406, { code: 'PGRST116', message: 'no rows' })
    return send(res, 200, page, { 'content-range': range })
  })
  return new Promise(resolve => server.listen(port, () => resolve(server)))
}
