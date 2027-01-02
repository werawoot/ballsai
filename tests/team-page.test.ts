import { createElement, type ComponentType, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'

// /team-members/[teamId]: only the coach who created the team sees it, numbers come from
// confirmed results only, and the team sheet holds a name and a position.
const db = vi.hoisted(() => ({ user: 'coach-1', query: '', tables: {} as Record<string, Record<string, unknown>[]>, missing: [] as string[], failing: [] as string[], rpcs: {} as Record<string, unknown[]> }))
vi.mock('@/lib/supabase-server', () => ({ createServerSupabaseClient: async () => ({
  auth: { getUser: async () => ({ data: { user: { id: db.user } } }) },
  // Functions by name; one that is not listed is missing, as before its SQL file is applied.
  rpc: async (name: string) => (db.failing.includes(name) ? { data: null, error: { code: '57014', message: 'timeout' } } : db.rpcs[name] ? { data: db.rpcs[name], error: null } : { data: null, error: { code: 'PGRST202', message: 'missing' } }),
  from: (table: string) => {
    let rows = db.tables[table] ?? []
    // As real PostgREST: team_members has no foreign key to athlete_profiles, so embedding
    // it fails with PGRST200 (team_members.athlete_id references auth.users only).
    let embedError = false
    const builder = {
      select: (columns = '') => { embedError = table === 'team_members' && columns.includes('athlete_profiles('); return builder },
      // A dotted column filters on an embedded row (team_events!inner(team_id)).
      eq: (column: string, value: unknown) => { const [head, tail] = column.split('.'); rows = rows.filter(row => (tail ? (row[head] as Record<string, unknown> | null)?.[tail] : row[column]) === value); return builder },
      gte: (column: string, value: string) => { rows = rows.filter(row => String(row[column]) >= value); return builder },
      in: (column: string, values: unknown[]) => { rows = rows.filter(row => values.includes(row[column])); return builder },
      order: () => builder,
      limit: () => builder,
      or: (filter: string) => { const ids = [...filter.matchAll(/team_[ab]_id\.eq\.([^,]+)/g)].map(m => m[1]); rows = rows.filter(row => ids.includes(row.team_a_id as string) || ids.includes(row.team_b_id as string)); return builder },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(embedError ? { data: null, error: { code: 'PGRST200', message: "Could not find a relationship between 'team_members' and 'athlete_profiles'" } } : db.missing.includes(table) ? { data: null, error: { code: 'PGRST205', message: 'missing' } } : { data: rows, error: null }).then(resolve),
    }
    return builder
  },
}) }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('not found') },
  redirect: (to: string) => { throw new Error(`redirect ${to}`) },
  usePathname: () => '/', useRouter: () => ({ push: () => {} }), useSearchParams: () => new URLSearchParams(db.query),
}))
vi.mock('next-intl/server', () => ({ getLocale: async () => 'th', getTranslations: async (namespace: string) => createTranslator({ locale: 'th', messages: th, namespace: namespace as never }) }))

import TeamPage from '@/app/team-members/[teamId]/page'

const render = async () => renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>, { locale: 'th', messages: th, timeZone: 'Asia/Bangkok' } as never,
  await (TeamPage as (props: never) => Promise<ReactElement>)({ params: Promise.resolve({ teamId: 'team-1' }) } as never)))

// The markup of one part of the page (TeamTabs), and the part that is open.
const partOf = (html: string, tab: string) => html.slice(html.indexOf(`data-part="${tab}"`)).split('data-part="').at(1) ?? ''
const openParts = (html: string) => [...html.matchAll(/data-part="(\w+)"(?! hidden)/g)].map(match => match[1])

const seed = () => {
  db.user = 'coach-1'
  db.query = ''
  db.missing = []
  db.failing = []
  db.rpcs = {}
  db.tables = {
    teams: [{ id: 'team-1', name: 'ขอนแก่น U13', tournament_id: 'cup', created_by: 'coach-1', tournaments: { name: 'BallDoenSai ทดสอบรอบแรก', start_date: '2026-10-24' } }],
    team_members: [
      { team_id: 'team-1', athlete_id: 'a-ton', status: 'accepted' },
      { team_id: 'team-1', athlete_id: 'a-palm', status: 'accepted' },
      { team_id: 'team-1', athlete_id: 'a-wait', status: 'pending' },
    ],
    athlete_profiles: [
      { user_id: 'a-ton', display_name: 'ต้น', position: 'FW' },
      { user_id: 'a-palm', display_name: 'ปาล์ม', position: 'GK' },
      { user_id: 'a-wait', display_name: 'รอตอบ', position: 'MF' },
    ],
    match_results: [
      { id: 'm1', tournament_id: 'cup', team_a_id: 'team-1', team_b_id: 'team-2', status: 'confirmed' },
      { id: 'm2', tournament_id: 'cup', team_a_id: 'team-2', team_b_id: 'team-1', status: 'void' },
    ],
    match_player_performances: [
      { match_result_id: 'm1', team_id: 'team-1', player_rank_id: 'r-ton', goals: 2, assists: 0, mvp: true },
      { match_result_id: 'm2', team_id: 'team-1', player_rank_id: 'r-ton', goals: 7, assists: 0, mvp: false },
    ],
    // No rank row: a coach cannot read the one of a member whose profile is not public (sql/135), and still sees their numbers.
    player_ranks: [],
    player_ratings: [{ id: 'pr-ton', player_rank_id: 'r-ton', player_id: 'a-ton' }],
  }
}

describe('/team-members/[teamId]', () => {
  it('shows the coach their team: confirmed numbers only, a dash for no match, accepted members only', async () => {
    seed()
    const html = await render()
    expect(html).toContain('ขอนแก่น U13')
    expect(html).toMatch(/ต้น<small>FW<\/small><\/th><td>1<\/td><td>2<\/td>/)
    expect(html).toMatch(/ปาล์ม<small>GK<\/small><\/th><td>—<\/td>/)
    expect(html).not.toContain('รอตอบ')
    expect(html).not.toContain('>7<')
    expect(html).not.toContain(th.teamPage.loadFailed)
  })

  it('asks whose numbers they are by two ids only, once sql/143 is on', async () => {
    seed()
    db.tables.player_ratings = []
    db.rpcs.team_match_athletes = [{ player_rank_id: 'r-ton', player_id: 'a-ton' }]
    expect(await render()).toMatch(/ต้น<small>FW<\/small><\/th><td>1<\/td><td>2<\/td>/)
  })

  it('says the numbers did not load when that question fails, never a dash as if nobody had played', async () => {
    seed()
    db.failing = ['team_match_athletes']
    expect(await render()).toContain(th.teamPage.loadFailed)
  })

  it('follows an account an admin corrected on the rank row, where the coach can read it', async () => {
    seed()
    db.tables.player_ratings = [{ id: 'pr-ton', player_rank_id: 'r-ton', player_id: 'wrong-account' }]
    db.tables.player_ranks = [{ id: 'r-ton', player_id: 'a-ton' }]
    expect(await render()).toMatch(/ต้น<small>FW<\/small><\/th><td>1<\/td><td>2<\/td>/)
  })

  it('puts the keeper first on the team sheet and states what it leaves out', async () => {
    seed()
    const html = await render()
    const sheet = html.slice(html.indexOf('id="team-sheet"'))
    expect(sheet.indexOf('<b>ปาล์ม</b>')).toBeLessThan(sheet.indexOf('<b>ต้น</b>'))
    expect(html).toContain(th.teamPage.sheetPrivacy)
  })

  it('is not found for anyone but the coach who created the team', async () => {
    seed()
    db.user = 'someone-else'
    await expect(render()).rejects.toThrow('not found')
  })

  it('offers the coach a skill rating per accepted member, with where each one stands (sql/69)', async () => {
    seed()
    db.tables.coach_skill_assessments = [{ team_id: 'team-1', athlete_id: 'a-ton', status: 'pending', created_at: '2026-10-09T00:00:00Z', speed: 70, stamina: null, strength: null, technique: null, vision: null }]
    const html = await render()
    expect(html).toContain(th.coachSkills.title)
    expect(html).toContain(th.coachSkills.status.pending)
    expect(html).toContain('คือยังไม่ประเมิน')
  })

  it('says the rating is not on yet, instead of failing, before SQL69 is applied', async () => {
    seed()
    db.missing = ['coach_skill_assessments']
    const html = await render()
    expect(html).toContain(th.coachSkills.notReady)
    expect(html).toContain('ขอนแก่น U13')
  })

  describe('team events (sql/70)', () => {
    const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
    const events = () => [
      { id: 'e-next', team_id: 'team-1', kind: 'training', title: 'ซ้อมเย็นวันพุธ', starts_at: inDays(2), location: 'สนามโรงเรียน', cancelled_at: null },
      { id: 'e-gone', team_id: 'team-1', kind: 'match', title: 'นัดที่ยกเลิก', starts_at: inDays(3), location: null, cancelled_at: inDays(-1) },
      { id: 'e-last', team_id: 'team-1', kind: 'training', title: 'ซ้อมเมื่อวาน', starts_at: inDays(-1), location: null, cancelled_at: null },
      { id: 'e-other', team_id: 'team-2', kind: 'training', title: 'ทีมอื่น', starts_at: inDays(2), location: null, cancelled_at: null },
    ]

    it('lists upcoming with who answered, leaves out cancelled and other teams, and shows attendance', async () => {
      seed()
      db.tables.team_events = events()
      db.tables.team_event_responses = [{ event_id: 'e-next', athlete_id: 'a-ton', answer: 'yes' }, { event_id: 'e-next', athlete_id: 'a-wait', answer: 'no' }]
      db.tables.team_event_attendance = [
        { event_id: 'e-last', athlete_id: 'a-ton', present: true, team_events: { team_id: 'team-1' } },
        { event_id: 'e-last', athlete_id: 'a-palm', present: false, team_events: { team_id: 'team-1' } },
      ]
      const html = await render()
      expect(html).toContain('ซ้อมเย็นวันพุธ')
      expect(html).toContain('สนามโรงเรียน')
      expect(html).not.toContain('นัดที่ยกเลิก')
      expect(html).not.toContain('ทีมอื่น')
      // A pending member's answer is not counted: 1 yes, 0 no, 1 waiting of two accepted.
      expect(html).toContain('มา 1 · ไม่มา 0 · ยังไม่ตอบ 1')
      expect(html).toContain('เช็กชื่อแล้ว: มา 1 คน')
      expect(html).toMatch(/ต้น<small>FW<\/small><\/th>(<td>[^<]*<\/td>){4}<td>100%<\/td>/)
      expect(html).toMatch(/ปาล์ม<small>GK<\/small><\/th>(<td>[^<]*<\/td>){4}<td>0%<\/td>/)
    })

    it('shows a dash, not 0%, for a member never checked', async () => {
      seed()
      db.tables.team_events = events()
      db.tables.team_event_attendance = []
      const html = await render()
      expect(html).toMatch(/ต้น<small>FW<\/small><\/th>(<td>[^<]*<\/td>){4}<td>—<\/td>/)
      expect(html).toContain(th.teamEvents.attendanceNone)
    })

    it('says events are not on yet, instead of failing, before SQL70 is applied', async () => {
      seed()
      db.missing = ['team_events']
      const html = await render()
      expect(html).toContain(th.teamEvents.notReady)
      expect(html).toContain('ขอนแก่น U13')
    })
  })

  describe('team announcements (sql/71)', () => {
    it('lists sent messages with who they went to and how many have read them', async () => {
      seed()
      db.tables.team_announcements = [
        { id: 'n1', team_id: 'team-1', body: 'เลื่อนซ้อมเป็น 5 โมงเย็น', created_at: '2026-10-12T09:00:00Z', to_athletes: true, to_guardians: true },
        { id: 'n9', team_id: 'team-2', body: 'ของทีมอื่น', created_at: '2026-10-12T09:00:00Z', to_athletes: true, to_guardians: false },
      ]
      db.tables.team_announcement_recipients = [
        { announcement_id: 'n1', read_at: '2026-10-12T10:00:00Z' },
        { announcement_id: 'n1', read_at: null },
        { announcement_id: 'n1', read_at: '2026-10-12T11:00:00Z' },
      ]
      const html = await render()
      expect(html).toContain('เลื่อนซ้อมเป็น 5 โมงเย็น')
      expect(html).not.toContain('ของทีมอื่น')
      expect(html).toContain('นักกีฬา + ผู้ปกครอง · อ่านแล้ว 2 จาก 3')
    })

    it('says announcements are not on yet before SQL71 is applied', async () => {
      seed()
      db.missing = ['team_announcements']
      expect(await render()).toContain(th.teamNews.notReady)
    })

    it('offers a reminder only on an upcoming event someone has not answered', async () => {
      seed()
      const soon = new Date(Date.now() + 2 * 86400000).toISOString()
      db.tables.team_events = [{ id: 'e1', team_id: 'team-1', kind: 'training', title: 'ซ้อม', starts_at: soon, location: null, cancelled_at: null }]
      db.tables.team_event_responses = [{ event_id: 'e1', athlete_id: 'a-ton', answer: 'yes' }]
      expect(await render()).toContain('เตือนคนที่ยังไม่ตอบ (1)')
      db.tables.team_event_responses.push({ event_id: 'e1', athlete_id: 'a-palm', answer: 'no' })
      expect(await render()).not.toContain('เตือนคนที่ยังไม่ตอบ')
    })
  })

  describe('team training plan (sql/72)', () => {
    it("opens on today's day of this week's plan, with the drills and the week's totals", async () => {
      const { weekStartOf, weekdayOf } = await import('@/lib/team-training')
      seed()
      db.tables.team_training_plans = [
        { team_id: 'team-1', week_start: weekStartOf(Date.now()), days: [{ day: weekdayOf(Date.now()), title: 'บอลติดเท้า', blocks: [{ drill: null, name: 'เลี้ยงบอลผ่านกรวย', minutes: 15, load: 2 }, { drill: null, name: 'เกมเล็ก', minutes: 30, load: 3 }] }] },
        { team_id: 'team-2', week_start: weekStartOf(Date.now()), days: [{ day: weekdayOf(Date.now()), title: '', blocks: [{ drill: null, name: 'ของทีมอื่น', minutes: 15, load: 2 }] }] },
      ]
      const html = await render()
      expect(html).toContain(th.teamTraining.title)
      expect(html).toContain('เลี้ยงบอลผ่านกรวย')
      expect(html).not.toContain('ของทีมอื่น')
      expect(html).toContain('ซ้อม 1 วัน · รวม 45 นาที')
      expect(html).toContain('ความหนักเฉลี่ย หนัก')
    })

    it('says plans are not on yet before SQL72 is applied', async () => {
      seed()
      db.missing = ['team_training_plans']
      expect(await render()).toContain(th.teamTraining.notReady)
    })
  })

  describe('coach notes (sql/73)', () => {
    it("lists this coach's notes for the picked member, with the PDPA notice", async () => {
      seed()
      db.tables.coach_athlete_notes = [
        { id: 'n1', team_id: 'team-1', athlete_id: 'a-ton', category: 'tactical', body: 'ยืนตำแหน่งดีขึ้น', created_at: '2026-10-10T03:00:00Z', expires_at: '2027-10-10T03:00:00Z' },
        { id: 'n2', team_id: 'team-1', athlete_id: 'a-palm', category: 'goal', body: 'โน้ตของปาล์ม', created_at: '2026-10-10T03:00:00Z', expires_at: '2027-10-10T03:00:00Z' },
      ]
      const html = await render()
      expect(html).toContain(th.coachNotes.title)
      expect(html).toContain(th.coachNotes.notice)
      expect(html).toContain('ยืนตำแหน่งดีขึ้น')
      expect(html).not.toContain('โน้ตของปาล์ม')
    })

    it('says notes are not on yet before SQL73 is applied', async () => {
      seed()
      db.missing = ['coach_athlete_notes']
      expect(await render()).toContain(th.coachNotes.notReady)
    })
  })

  describe('minutes played (sql/74)', () => {
    it("adds the coach's minutes to the stats and opens the latest confirmed match's sheet", async () => {
      seed()
      db.tables.match_results = [
        { id: 'm1', tournament_id: 'cup', team_a_id: 'team-1', team_b_id: 'team-2', status: 'confirmed', team_a_score: 2, team_b_score: 1, created_at: '2026-10-05T03:00:00Z' },
        { id: 'm2', tournament_id: 'cup', team_a_id: 'team-2', team_b_id: 'team-1', status: 'void', team_a_score: 0, team_b_score: 9, created_at: '2026-10-06T03:00:00Z' },
      ]
      db.tables.teams.push({ id: 'team-2', name: 'โคราช U13', created_by: 'coach-2' })
      db.tables.team_match_minutes = [{ team_id: 'team-1', match_result_id: 'm1', match_length: 50 }]
      db.tables.team_match_minute_entries = [
        { team_id: 'team-1', match_result_id: 'm1', athlete_id: 'a-ton', started: true, on_minute: null, off_minute: 35, minutes: 35 },
        { team_id: 'team-1', match_result_id: 'm2', athlete_id: 'a-ton', started: true, on_minute: null, off_minute: null, minutes: 50 },
      ]
      const html = await render()
      expect(html).toContain(th.matchMinutes.title)
      expect(html).toContain('5/10 · 2-1 · โคราช U13')
      expect(html).toMatch(/ต้น<small>FW<\/small><\/th>(<td>[^<]*<\/td>){5}<td>35<\/td>/)
      expect(html).toMatch(/ปาล์ม<small>GK<\/small><\/th>(<td>[^<]*<\/td>){5}<td>—<\/td>/)
      expect(html).toMatch(/aria-pressed="true"[^>]*>ตัวจริง</)
    })

    it('says minutes are not on yet before SQL74 is applied', async () => {
      seed()
      db.missing = ['team_match_minutes']
      expect(await render()).toContain(th.matchMinutes.notReady)
    })
  })
})


// Assistant coaches (sql/75): an accepted assistant opens the team through team_for_staff
// and gets the everyday tools; coach notes and skill ratings stay with the head coach.
describe('/team-members/[teamId] staff (sql/75)', () => {
  const staff = (me: string) => [
    { id: null, user_id: 'coach-1', name: 'โค้ชใหญ่', email: null, status: 'accepted', is_head: true, is_me: me === 'coach-1' },
    { id: 'st-1', user_id: 'assist-1', name: 'โค้ชเล็ก', email: me === 'coach-1' ? 'lek@example.com' : null, status: 'accepted', is_head: false, is_me: me === 'assist-1' },
  ]
  const asAssistant = () => {
    seed()
    db.user = 'assist-1'
    db.rpcs.team_for_staff = [{ id: 'team-1', name: 'ขอนแก่น U13', tournament_id: 'cup', tournament_name: 'BallDoenSai ทดสอบรอบแรก', start_date: '2026-10-24', is_head: false }]
    db.rpcs.team_staff_list = staff('assist-1')
    db.tables.coach_athlete_notes = [{ id: 'n1', team_id: 'team-1', athlete_id: 'a-ton', category: 'technical', body: 'โน้ตลับของหัวหน้าโค้ช', created_at: '2026-10-09T00:00:00Z', expires_at: '2027-10-09T00:00:00Z' }]
    db.tables.coach_skill_assessments = [{ team_id: 'team-1', athlete_id: 'a-ton', status: 'pending', created_at: '2026-10-09T00:00:00Z', speed: 70, stamina: null, strength: null, technique: null, vision: null }]
  }

  it('opens the team for an accepted assistant, with stats, events, minutes and the staff list', async () => {
    asAssistant()
    const html = await render()
    expect(html).toContain('ขอนแก่น U13')
    expect(html).toContain('BallDoenSai ทดสอบรอบแรก')
    expect(html).toMatch(/ต้น<small>FW<\/small><\/th><td>1<\/td><td>2<\/td>/)
    expect(html).toContain(th.teamEvents.title)
    expect(html).toContain(th.matchMinutes.title)
    expect(html).toContain(th.teamStaff.title)
    expect(html).toContain('โค้ชใหญ่')
    expect(html).toContain(th.teamStaff.assistantNote)
    expect(html).toContain(th.teamStaff.leave)
  })

  it('never shows an assistant the coach notes or the skill ratings, nor the invite form', async () => {
    asAssistant()
    const html = await render()
    expect(html).not.toContain('id="tp-notes"')
    expect(html).not.toContain('โน้ตลับของหัวหน้าโค้ช')
    expect(html).not.toContain('id="tp-skills"')
    expect(html).not.toContain(th.teamStaff.invite)
    expect(html).not.toContain('lek@example.com')
  })

  it('gives the head coach the invite form, each assistant with their email, and remove', async () => {
    seed()
    db.rpcs.team_staff_list = [...staff('coach-1'), { id: 'st-2', user_id: 'assist-2', name: '', email: 'new@example.com', status: 'pending', is_head: false, is_me: false }]
    const html = await render()
    expect(html).toContain(th.teamStaff.invite)
    expect(html).toContain('lek@example.com')
    expect(html).toContain('new@example.com')
    expect(html).toContain(th.teamStaff.pending)
    expect(html).toContain(th.teamStaff.remove)
    expect(html).toContain(th.teamStaff.withdraw)
    expect(html).toContain('id="tp-notes"')
    expect(html).toContain('id="tp-skills"')
  })

  it('is not found for someone who is not on the staff', async () => {
    seed()
    db.user = 'someone-else'
    db.rpcs.team_for_staff = []
    await expect(render()).rejects.toThrow('not found')
  })

  it('keeps working for the head coach before SQL75, saying assistants are not on yet', async () => {
    seed()
    const html = await render()
    expect(html).toContain('ขอนแก่น U13')
    expect(html).toContain(th.teamStaff.notReady)
  })
})

// W1 findings F2, F6, F7 (docs/w1-coach-tools-findings.md).
describe('/team-members/[teamId] W1 fixes', () => {
  it('F2: shows the staff a private member\'s name and position through team_roster_names (sql/76)', async () => {
    seed()
    db.tables.athlete_profiles = []
    db.rpcs.team_roster_names = [{ team_id: 'team-1', athlete_id: 'a-ton', display_name: 'ต้นโปรไฟล์ส่วนตัว', position: 'FW' }]
    const html = await render()
    expect(html).toMatch(/ต้นโปรไฟล์ส่วนตัว<small>FW<\/small>/)
  })

  it('F7: warns that an announcement would reach nobody while the team has no accepted member, and holds the send button', async () => {
    seed()
    db.tables.team_members = []
    const html = await render()
    expect(html).toContain(th.teamNews.noRecipients)
    const news = html.slice(html.indexOf('id="tp-news"'), html.indexOf('data-part="squad"'))
    expect(news).toMatch(/<button[^>]*disabled=""[^>]*>(<svg[\s\S]*?<\/svg>)?ส่งประกาศ<\/button>/)
  })

  it('F6: marks the chosen audience with a tick, not only a colour', async () => {
    seed()
    const html = await render()
    const news = html.slice(html.indexOf('id="tp-news"'), html.indexOf('data-part="squad"'))
    expect(news.match(/aria-pressed="true"[^>]*>(<svg[^>]*class="[^"]*tn-tick)/g)).toHaveLength(2)
  })
})

describe('/team-members/[teamId] W1 fix F3 (sql/76)', () => {
  it('asks a coach without a name to add one, on their own row only', async () => {
    seed()
    db.rpcs.team_staff_list = [{ id: null, user_id: 'coach-1', name: '', email: null, status: 'accepted', is_head: true, is_me: true }]
    const html = await render()
    // The message quotes the placeholder, which HTML escapes.
    expect(html).toContain(th.teamStaff.nameMissing.replaceAll('"', '&quot;'))
    expect(html).toContain(th.teamStaff.setName)
  })

  it('offers to edit a name already set, without the warning', async () => {
    seed()
    db.rpcs.team_staff_list = [{ id: null, user_id: 'coach-1', name: 'โค้ชเอก', email: null, status: 'accepted', is_head: true, is_me: true }]
    const html = await render()
    expect(html).not.toContain(th.teamStaff.nameMissing.replaceAll('"', '&quot;'))
    expect(html).toContain(th.teamStaff.editName)
  })
})


describe('/team-members/[teamId]: a coach\'s own team (sql/78)', () => {
  it('lets the head coach enter an open tournament with accepted members, told and able to withdraw (D1)', async () => {
    seed()
    db.tables.teams = [{ id: 'team-1', name: 'Lions', tournament_id: null, created_by: 'coach-1', tournaments: null }]
    db.tables.tournaments = [{ id: 'cup', name: 'ศึกชิงถ้วย', start_date: '2026-10-24', location: 'ขอนแก่น', status: 'open' }]
    const html = await render()
    expect(html).toContain('พาทีมลงแข่ง')
    expect(partOf(html, 'manage')).toContain('พาทีมลงแข่ง')
  })

  it('does not offer it on a tournament team', async () => {
    seed()
    expect(await render()).not.toContain('พาทีมลงแข่ง')
  })
})

// Delete my team (sql/79, owner decisions 15 Oct 2026, docs/delete-team-v1.md).
describe('/team-members/[teamId]: delete the team (sql/79)', () => {
  it('offers the head coach of a team still in draft to delete it, typing its name first (D3)', async () => {
    seed()
    db.tables.teams = [{ id: 'team-1', name: 'Lions', tournament_id: null, status: 'draft', created_by: 'coach-1', tournaments: null }]
    const html = await render()
    expect(html).toContain(th.ownTeam.deleteTitle)
    expect(html).toContain('id="tp-delete-name"')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*ลบทีมนี้ถาวร/)
    // What goes and who is told (D1), before anything is typed.
    expect(html).toContain('ผลแข่ง การ์ด และประวัติของนักกีฬาไม่หาย')
    expect(html).toContain('แจ้งเตือน')
  })

  it('says a team already sent to the organizer cannot be deleted, with no form', async () => {
    seed()
    db.tables.teams = [{ ...db.tables.teams[0], status: 'pending' }]
    const html = await render()
    expect(html).toContain(th.ownTeam.deleteLocked)
    expect(html).not.toContain('id="tp-delete-name"')
  })

  it('never offers it to an assistant coach', async () => {
    seed()
    db.user = 'assist-1'
    db.rpcs.team_for_staff = [{ id: 'team-1', name: 'ขอนแก่น U13', tournament_id: 'cup', tournament_name: 'Cup', start_date: '2026-10-24', is_head: false }]
    db.rpcs.team_staff_list = []
    const html = await render()
    expect(html).not.toContain(th.ownTeam.deleteTitle)
  })
})


// One part at a time, each one tap away (T85; owner, 31 Dec 2026).
describe('/team-members/[teamId]: five parts', () => {
  const ownTeam = () => { db.tables.teams = [{ id: 'team-1', name: 'Lions', tournament_id: null, status: 'draft', created_by: 'coach-1', tournaments: null }] }
  const request = { request_id: 'q1', display_name: 'ฟ้า', athlete_position: 'MF', birth_year: 2013, created_at: '2026-12-30T00:00:00Z' }

  it('has a tab for every part and shows one of them, with nothing lost from the page', async () => {
    seed()
    const html = await render()
    for (const tab of ['events', 'squad', 'plan', 'notes', 'manage'] as const) {
      expect(html).toMatch(new RegExp(`<a href="\\?tab=${tab}"[^>]*>(<svg[\\s\\S]*?</svg>)?${th.teamPage.tabs[tab]}`))
    }
    expect(openParts(html)).toEqual(['events'])
    expect(html.match(/aria-current="page"[^>]*>/g)).toHaveLength(1)
    expect(partOf(html, 'events')).toContain('href="#tp-news"')
    const ids = { events: ['tp-events', 'tp-news'], squad: ['tp-stats', 'tp-sheet'], plan: ['tp-training'], notes: ['tp-notes', 'tp-minutes', 'tp-skills'], manage: ['tp-staff'] }
    for (const [tab, headings] of Object.entries(ids)) for (const id of headings) expect(partOf(html, tab)).toContain(`id="${id}"`)
  })

  it('asks what to record first, and shows that one alone', async () => {
    seed()
    const notes = partOf(await render(), 'notes')
    const records = th.teamPage.records
    expect([...notes.matchAll(/aria-pressed="(true|false)" data-record="(\w+)"/g)].map(match => [match[2], match[1]])).toEqual([['notes', 'true'], ['minutes', 'false'], ['skills', 'false']])
    for (const name of [records.notes, records.minutes, records.skills]) expect(notes).toContain(name)
    // The other two stay in the page, closed, so what was typed in them is kept.
    expect(notes.match(/class="tp-record" hidden=""/g)).toHaveLength(2)
    expect(notes).toMatch(/class="tp-record"><section[^>]*aria-labelledby="tp-notes"/)
  })

  it('asks nothing when there is one thing to record: an assistant coach has the minutes', async () => {
    seed()
    db.user = 'assist-1'
    db.rpcs.team_for_staff = [{ id: 'team-1', name: 'ขอนแก่น U13', tournament_id: 'cup', tournament_name: 'Cup', start_date: '2026-10-24', is_head: false }]
    db.rpcs.team_staff_list = []
    const notes = partOf(await render(), 'notes')
    expect(notes).toContain('id="tp-minutes"')
    expect(notes).not.toContain('data-record=')
    expect(notes).not.toContain('class="tp-record" hidden=""')
  })

  it('opens the part the address names, and ignores one it does not know', async () => {
    seed()
    db.query = 'tab=notes'
    expect(openParts(await render())).toEqual(['notes'])
    db.query = 'tab=nope'
    expect(openParts(await render())).toEqual(['events'])
  })

  it('opens on the players, with the join link, while nobody has joined; a part with nobody to write about says so', async () => {
    seed()
    ownTeam()
    db.tables.team_members = []
    const html = await render()
    expect(openParts(html)).toEqual(['squad'])
    expect(partOf(html, 'notes')).toContain(th.teamPage.noMembers)
    expect(partOf(html, 'notes')).toContain('href="/team-members/team-1?tab=squad#tp-join"')
  })

  it('opens on the players while somebody waits for an answer, and says how many on the tab', async () => {
    seed()
    ownTeam()
    db.rpcs.my_team_join_link = [{ token: 'a'.repeat(32), open: true }]
    db.rpcs.team_join_requests_for = [request]
    const html = await render()
    expect(openParts(html)).toEqual(['squad'])
    expect(html).toMatch(/<span class="tp-tab-count"><span class="sr-only">คำขอเข้าทีม <\/span>1<\/span>/)
    db.rpcs.team_join_requests_for = []
    expect(await render()).not.toContain('tp-tab-count')
  })

  it('shows three sessions of each list and folds the rest, none left out', async () => {
    seed()
    const at = (days: number) => new Date(Date.now() + days * 86400000).toISOString()
    db.tables.team_events = [-1, -2, -3, -4, -5, 1, 2, 3].map(day => ({ id: `e${day}`, team_id: 'team-1', kind: 'training', title: `ซ้อม(${day})`, starts_at: at(day), location: null, cancelled_at: null }))
    const html = partOf(await render(), 'events')
    expect(html.match(/tp-rest/g)).toHaveLength(1)
    expect(html).toContain('ดูอีก 2 นัด')
    const fold = html.slice(html.indexOf('tp-rest'))
    for (const day of [-4, -5]) expect(fold).toContain(`ซ้อม(${day})`)
    for (const day of [-1, -2, -3, 1, 2, 3]) expect(html.slice(0, html.indexOf('tp-rest'))).toContain(`ซ้อม(${day})`)
  })
})
