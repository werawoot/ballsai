import { createElement, type ComponentType, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'

// The database is the boundary: tables answered with eq/in filters, as PostgREST would.
// The signed-in user is db.user.
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, user: 'u1', failing: new Set<string>() }))
function fakeClient() {
  const from = (table: string) => {
    let rows = db.tables[table] ?? []
    // As real PostgREST: team_members has no foreign key to athlete_profiles, so embedding
    // it fails with PGRST200 (team_members.athlete_id references auth.users only).
    let embedError = false
    const builder = {
      select: (columns = '') => { embedError = table === 'team_members' && columns.includes('athlete_profiles('); return builder },
      eq: (column: string, value: unknown) => { rows = rows.filter(row => row[column] === value); return builder },
      in: (column: string, values: unknown[]) => { rows = rows.filter(row => values.includes(row[column])); return builder },
      order: () => builder,
      limit: () => builder,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(embedError ? { data: null, error: { code: 'PGRST200', message: "Could not find a relationship between 'team_members' and 'athlete_profiles'" } } : db.failing.has(table) ? { data: null, error: { message: 'boom' } } : { data: rows, error: null }).then(resolve),
    }
    return builder
  }
  // Functions: the seeded rows under the function's name, or missing like before the file.
  // my_team_hub (sql/92) wraps ten of them in one call: its memberships are the user's own
  // team_members rows in sql/82's shape, and each list is the rows seeded under the function
  // it wraps (my_upcoming_team_events, my_team_announcements, ...).
  const rpc = async (name: string) => {
    if (name === 'my_team_hub') {
      if (db.failing.has('my_team_hub')) return { data: null, error: { code: '57014', message: 'timeout' } }
      const list = (fn: string) => db.tables[fn] ?? []
      const memberships = (db.tables.team_members ?? []).filter(row => row.athlete_id === db.user).map(row => {
        const teams = row.teams as { name?: string; status?: string; kind?: string } | undefined
        return { member_id: row.id, team_id: row.team_id, status: row.status, invited_at: row.invited_at ?? null, created_at: row.created_at ?? null,
          team_name: teams?.name ?? null, team_status: teams?.status ?? null, team_kind: teams?.kind ?? null, tournament_name: null, tournament_location: null }
      })
      return { data: {
        memberships, entries: list('my_entry_rosters'), events: list('my_upcoming_team_events'), child_teams: list('my_children_team_memberships'),
        news: list('my_team_announcements'), plans: list('my_team_training_plans'), notes: list('my_coach_notes'), minutes: list('my_match_minutes'),
        staff_teams: list('my_staff_teams'), team_staff: list('my_team_staff'),
      }, error: null }
    }
    return db.tables[name] ? { data: db.tables[name], error: null } : { data: null, error: { code: 'PGRST202', message: 'missing' } }
  }
  return { from, rpc, auth: { getUser: async () => ({ data: { user: { id: db.user } } }) } }
}
vi.mock('@supabase/ssr', () => ({ createServerClient: () => fakeClient() }))
vi.mock('next/headers', () => ({ cookies: () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`redirect ${to}`) },
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/team-members',
}))
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'th',
  getTranslations: async (namespace?: string) => createTranslator({ locale: 'th', messages: th, namespace } as never),
}))

import TeamMembersPage from '@/app/team-members/page'

const render = async (searchParams?: Record<string, string>) =>
  renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>, { locale: 'th', messages: th, timeZone: 'Asia/Bangkok' } as never,
    await (TeamMembersPage as (props: { searchParams?: Promise<Record<string, string>> }) => Promise<ReactElement>)({ searchParams: searchParams && Promise.resolve(searchParams) })))
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1])

const team = { id: 'tm1', name: 'ขอนแก่น U13', tournament_id: 't1', status: 'draft', created_by: 'u1', created_at: '2026-10-01', tournaments: { name: 'ศึกชิงถ้วย', fee: 1500 } }
const invite = { id: 'm1', team_id: 'tm9', athlete_id: 'u1', status: 'pending', invited_at: '2026-10-01', created_at: '2026-10-01', teams: { name: 'ทีมที่เชิญ' } }

describe('/team-members for someone with no team and no invitation', () => {
  it('says there is no team yet and offers the tournaments, not a card about invitations', async () => {
    db.user = 'u1'; db.tables = { teams: [], team_members: [], coach_attestations: [] }
    const html = await render()
    expect(html).toContain('ยังไม่มีทีม')
    // Report 11, Phase 2: the main button is something this person can do now, alone
    // (AGENTS.md product rule); the tournaments stay as the coach's way in.
    expect(html).toMatch(/class="[^"]*ui-btn-primary[^"]*"[^>]*href="\/training"|href="\/training"[^>]*class="[^"]*ui-btn-primary/)
    expect(hrefs(html)).toContain('/tournaments')
    expect(html).not.toContain('เริ่มจากเลือกรายการที่เปิดรับสมัคร')
    expect(html).not.toContain('คำเชิญของฉัน')
    expect(html).not.toContain('เชิญนักกีฬา')
  })

  it('tells an athlete where invitations will appear', async () => {
    db.user = 'u1'; db.tables = { teams: [], team_members: [], coach_attestations: [] }
    expect(await render()).toContain('โค้ชจะส่งคำเชิญมาที่นี่')
  })
})

describe('/team-members when there is something to show', () => {
  it('shows a pending invitation to an athlete without the empty state', async () => {
    db.user = 'u1'; db.tables = { teams: [], team_members: [invite], coach_attestations: [] }
    const html = await render()
    expect(html).toContain('ทีมที่เชิญ')
    expect(html).toContain('คำเชิญของฉัน')
    expect(html).not.toContain('ยังไม่มีทีม')
  })

  it('shows a coach their team and the invite form, with no empty "my invitations" card', async () => {
    db.user = 'u1'; db.tables = { teams: [team], team_members: [], coach_attestations: [] }
    const html = await render()
    expect(html).toContain('เชิญนักกีฬาคนแรก')
    expect(html).not.toContain('คำเชิญของฉัน')
    expect(html).not.toContain('ยังไม่มีทีม')
  })
})

describe('an invitation says what each answer does, in words', () => {
  const pendingInvite = { ...invite }
  it('has labelled buttons and one sentence for each answer', async () => {
    db.user = 'u1'; db.tables = { teams: [], team_members: [pendingInvite], coach_attestations: [] }
    const html = await render()
    expect(html).toMatch(/<button[^>]*>[^<]*เข้าร่วมทีม/)
    expect(html).toMatch(/<button[^>]*>[^<]*ไม่เข้าร่วม/)
    expect(html).toContain('โค้ชเลือกคุณลงผลแข่งของทีมนี้ได้เมื่อทีมได้รับการยืนยัน และโค้ชจะเห็นชื่อในโปรไฟล์ของคุณ')
    expect(html).toContain('โค้ชจะเห็นว่าคุณไม่เข้าร่วม')
  })

  it('shows no answer buttons once answered', async () => {
    db.user = 'u1'; db.tables = { teams: [], team_members: [{ ...invite, status: 'accepted' }], coach_attestations: [] }
    const html = await render()
    expect(html).toContain('เข้าร่วมแล้ว')
    expect(html).not.toContain('ไม่เข้าร่วม')
  })
})

describe('/team-members: the second of the three steps (UX mockup v3-A)', () => {
  const member = (id: string, status: string) => ({ id, team_id: 'tm1', athlete_id: `a-${id}`, status, invited_at: '2026-10-02', created_at: '2026-10-02' })
  const coach = (members: ReturnType<typeof member>[] = [], teams: typeof team[] = [team]) => {
    db.user = 'u1'; db.failing = new Set()
    db.tables = { teams, team_members: members, coach_attestations: [], athlete_profiles: members.map(row => ({ user_id: row.athlete_id, display_name: `Player ${row.id}` })) }
  }

  it('shows the three steps, the second one current, and asks for one email first', async () => {
    coach()
    const html = await render()
    expect(html).toContain('สร้างทีม')
    expect(html).toContain('เชิญสมาชิก')
    expect(html).toContain('ส่งสมัครและชำระเงิน')
    expect(html).toContain('aria-current="step"')
    expect(html).toContain('เชิญนักกีฬาคนแรก')
    expect(html.match(/type="email"/g)).toHaveLength(1)
    expect(html).not.toContain('<textarea')
  })

  it('a free tournament\'s steps and button say submit, not pay', async () => {
    coach([], [{ ...team, tournaments: { name: 'ศึกชิงถ้วย', fee: 0 } }])
    const html = await render()
    expect(html).toContain('>ส่งสมัคร<')
    expect(html).not.toContain('ส่งสมัครและชำระเงิน')
    expect(html).not.toContain('ไปขั้นชำระเงิน')
  })

  it('puts the invitation form before the roster overview', async () => {
    coach()
    const html = await render()
    expect(html.indexOf('type="email"')).toBeGreaterThan(-1)
    expect(html.indexOf('type="email"')).toBeLessThan(html.indexOf('ขั้นต่อไป'))
  })

  it('says why the team cannot be submitted yet, and disables the button', async () => {
    coach([member('1', 'pending')])
    const html = await render()
    expect(html).toContain('ส่งสมัครได้เมื่อมีนักกีฬาตอบรับอย่างน้อย 1 คน (ตอนนี้ 0 คน)')
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*ส่งสมัครรายการ/)
  })

  it('loads the roster with each member\'s name, without the roster load warning', async () => {
    coach([member('1', 'accepted')])
    const html = await render()
    expect(html).toContain('Player 1')
    expect(html).not.toContain('โหลดรายชื่อสมาชิกไม่สำเร็จ')
  })

  it('lets the coach submit once one athlete has accepted', async () => {
    coach([member('1', 'accepted')])
    const html = await render()
    expect(html).not.toContain('ส่งสมัครได้เมื่อมีนักกีฬาตอบรับอย่างน้อย 1 คน')
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>[^<]*ส่งสมัครรายการ/)
    expect(html).toMatch(/<button[^>]*>[^<]*ส่งสมัครรายการ/)
  })

  it('asks which team only when there is more than one', async () => {
    coach()
    expect(await render()).not.toContain('<select')
    coach([], [team, { ...team, id: 'tm2', name: 'ทีมที่สอง' }])
    expect(await render()).toContain('<select')
  })
})

describe('/team-members when a lookup fails', () => {
  it('says the team could not be loaded instead of "no team yet"', async () => {
    db.user = 'u1'; db.failing = new Set(['teams'])
    db.tables = { teams: [team], team_members: [], coach_attestations: [] }
    const html = await render()
    expect(html).toContain('โหลดข้อมูลทีมไม่สำเร็จ')
    expect(html).not.toContain('ยังไม่มีทีม')
  })

  it('says the invitations could not be loaded instead of "no team yet"', async () => {
    db.user = 'u1'; db.failing = new Set(['my_team_hub'])
    db.tables = { teams: [], team_members: [invite], coach_attestations: [] }
    const html = await render()
    expect(html).toContain('โหลดข้อมูลทีมไม่สำเร็จ')
    expect(html).not.toContain('ยังไม่มีทีม')
  })
})

describe('/team-members: a skill rating from the coach waits for the athlete (sql/69)', () => {
  it('shows the pending rating with accept and decline, and says what each does', async () => {
    db.user = 'u1'
    db.failing = new Set()
    db.tables = { teams: [], team_members: [invite], coach_attestations: [], coach_skill_assessments: [
      { id: 'p1', athlete_id: 'u1', status: 'pending', created_at: '2026-10-09', speed: 70, stamina: null, strength: null, technique: 64, vision: null, teams: { name: 'ขอนแก่น U13' } },
      { id: 'p2', athlete_id: 'u1', status: 'accepted', created_at: '2026-10-01', speed: 50, stamina: null, strength: null, technique: null, vision: null, teams: { name: 'ทีมเก่า' } },
    ] }
    const html = await render()
    expect(html).toContain(th.coachSkills.inboxTitle)
    expect(html).toContain('จากโค้ชทีม ขอนแก่น U13')
    expect(html).toContain('>ยอมรับ<')
    expect(html).toContain('>ไม่ยอมรับ<')
    expect(html).not.toContain('ทีมเก่า')
  })

  it('shows nothing about ratings before SQL69 exists', async () => {
    db.user = 'u1'
    db.failing = new Set(['coach_skill_assessments'])
    db.tables = { teams: [], team_members: [invite], coach_attestations: [] }
    const html = await render()
    expect(html).not.toContain(th.coachSkills.inboxTitle)
    db.failing = new Set()
  })
})

describe('/team-members team events (sql/70)', () => {
  it('shows an athlete their upcoming event with มาได้ / มาไม่ได้', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = { teams: [], team_members: [], coach_attestations: [], my_upcoming_team_events: [
      { event_id: 'e1', team_id: 'tm1', team_name: 'ขอนแก่น U13', kind: 'training', title: 'ซ้อมเย็นวันพุธ', starts_at: '2026-10-14T10:00:00Z', location: 'สนามโรงเรียน', note: null, athlete_id: 'u1', athlete_name: 'ต้น', answer: 'no' },
    ] }
    const html = await render()
    expect(html).toContain(th.teamEvents.myTitle)
    expect(html).toContain('ซ้อมเย็นวันพุธ')
    expect(html).toMatch(/aria-pressed="true"[^>]*>มาไม่ได้</)
  })
})

describe('/team-members team announcements (sql/71)', () => {
  it('shows the newest message first and marks an unread one as new', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = { teams: [], team_members: [], coach_attestations: [], my_team_announcements: [
      { id: 'n2', team_name: 'ขอนแก่น U13', body: 'เลื่อนซ้อมเป็น 5 โมงเย็น ใส่ชุดสีแดง', created_at: '2026-10-12T09:00:00Z', read_at: null },
      { id: 'n1', team_name: 'ขอนแก่น U13', body: 'พรุ่งนี้ซ้อมตามปกติ', created_at: '2026-10-11T09:00:00Z', read_at: '2026-10-11T10:00:00Z' },
    ] }
    const html = await render()
    expect(html).toContain(th.teamNews.myTitle)
    expect(html.indexOf('เลื่อนซ้อมเป็น 5 โมงเย็น')).toBeLessThan(html.indexOf('พรุ่งนี้ซ้อมตามปกติ'))
    expect(html.match(new RegExp(`>${th.teamNews.unread}<`, 'g'))).toHaveLength(1)
  })

  it('shows no announcement section before SQL71 is applied', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = { teams: [], team_members: [], coach_attestations: [] }
    expect(await render()).not.toContain(th.teamNews.myTitle)
  })
})

describe('/team-members team training plan (sql/72)', () => {
  it("marks today, links a library drill to its how-to and words the load", async () => {
    const { weekStartOf, weekdayOf } = await import('@/lib/team-training')
    db.user = 'u1'; db.failing = new Set(); db.tables = { teams: [], team_members: [], coach_attestations: [], my_team_training_plans: [
      { team_id: 'tm1', team_name: 'ขอนแก่น U13', week_start: weekStartOf(Date.now()), days: [{ day: weekdayOf(Date.now()), title: 'บอลติดเท้า', blocks: [
        { drill: 'a1-react-jog', name: 'วิ่งเหยาะ หยุดและเปลี่ยนทิศตามสัญญาณ', minutes: 10, load: 1 },
        { drill: null, name: 'เกมเล็ก 5 ต่อ 5', minutes: 25, load: 3 },
      ] }] },
    ] }
    const html = await render()
    expect(html).toContain(th.teamTraining.today)
    expect(html).toContain('href="/training/drills/a1-react-jog"')
    expect(html).toContain('เกมเล็ก 5 ต่อ 5')
    expect(html).toContain('25 นาที · หนัก')
  })

  it('shows no plan section before SQL72 is applied', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = { teams: [], team_members: [], coach_attestations: [] }
    expect(await render()).not.toContain(th.teamTraining.myTitle)
  })
})


describe('/team-members plan days already past', () => {
  it('leaves out the days of this week that are over', async () => {
    const { weekStartOf, weekdayOf } = await import('@/lib/team-training')
    const today = weekdayOf(Date.now())
    const days = [{ day: today, title: '', blocks: [{ drill: null, name: 'วันนี้ซ้อม', minutes: 10, load: 1 }] }]
    if (today > 0) days.unshift({ day: (today - 1) as typeof today, title: '', blocks: [{ drill: null, name: 'เมื่อวานซ้อม', minutes: 10, load: 1 }] })
    db.user = 'u1'; db.failing = new Set(); db.tables = { teams: [], team_members: [], coach_attestations: [], my_team_training_plans: [{ team_id: 'tm1', team_name: 'ทีม', week_start: weekStartOf(Date.now()), days }] }
    const html = await render()
    expect(html).toContain('วันนี้ซ้อม')
    expect(html).not.toContain('เมื่อวานซ้อม')
  })
})

describe('/team-members coach notes (sql/73)', () => {
  it('shows the athlete the notes about them, with no report button once reported', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = { teams: [], team_members: [], coach_attestations: [], my_coach_notes: [
      { id: 'n1', team_name: 'ขอนแก่น U13', athlete_id: 'u1', athlete_name: 'ต้น', category: 'goal', body: 'ฝึกยิงเท้าซ้ายวันละ 20 ครั้ง', created_at: '2026-10-10T03:00:00Z', expires_at: '2027-10-10T03:00:00Z', reported: true },
    ] }
    const html = await render()
    expect(html).toContain(th.coachNotes.myNotice)
    expect(html).toContain('ฝึกยิงเท้าซ้ายวันละ 20 ครั้ง')
    expect(html).not.toContain('เกี่ยวกับ ต้น')
    expect(html).not.toContain(th.coachNotes.report + '<')
    expect(html).toContain(th.coachNotes.reported)
  })
})


// Assistant coaches (sql/75): the invited person answers here, an assistant finds their
// teams here, and athletes and guardians see every adult on their team's staff.
describe('/team-members assistant coaches (sql/75)', () => {
  const base = () => ({ teams: [], team_members: [], coach_attestations: [] })

  it('shows a pending invitation with the 18+ confirmation, what the assistant will see, and both answers', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = { ...base(), my_staff_teams: [
      { staff_id: 's1', team_id: 'tm1', team_name: 'ขอนแก่น U13', tournament_name: 'ศึกชิงถ้วย', status: 'pending', head_name: 'โค้ชใหญ่', invited_at: '2026-10-10T00:00:00Z' },
    ] }
    const html = await render()
    expect(html).toContain(th.teamStaff.invitesTitle)
    expect(html).toContain('ทีม ขอนแก่น U13 · หัวหน้าโค้ช โค้ชใหญ่')
    expect(html).toContain(th.teamStaff.adultConfirm)
    expect(html).toContain(th.teamStaff.duty)
    expect(html).toMatch(new RegExp(`disabled=""[^>]*>[^<]*(<svg[\\s\\S]*?</svg>)?${th.teamStaff.accept}<`))
    expect(html).toContain(th.teamStaff.decline)
    expect(html).not.toContain('ยังไม่มีทีม')
  })

  it('links an accepted assistant to the team page instead of showing "no team yet"', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = { ...base(), my_staff_teams: [
      { staff_id: 's1', team_id: 'tm1', team_name: 'ขอนแก่น U13', tournament_name: null, status: 'accepted', head_name: 'โค้ชใหญ่', invited_at: '2026-10-10T00:00:00Z' },
    ] }
    const html = await render()
    expect(html).toContain(th.teamStaff.myTeamsTitle)
    expect(hrefs(html)).toContain('/team-members/tm1')
    expect(html).not.toContain('ยังไม่มีทีม')
    expect(html).not.toContain(th.teamStaff.adultConfirm)
  })

  it('shows an athlete every adult on the team staff, head coach first', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = { ...base(), my_team_staff: [
      { team_id: 'tm1', team_name: 'ขอนแก่น U13', name: 'โค้ชเล็ก', is_head: false },
      { team_id: 'tm1', team_name: 'ขอนแก่น U13', name: 'โค้ชใหญ่', is_head: true },
      { team_id: 'tm1', team_name: 'ขอนแก่น U13', name: '', is_head: false },
    ] }
    const html = await render()
    expect(html).toContain(th.teamStaff.familyTitle)
    expect(html.indexOf('โค้ชใหญ่')).toBeLessThan(html.indexOf('โค้ชเล็ก'))
    expect(html).toContain(th.teamStaff.unnamed)
    expect(html).toContain(th.teamStaff.familyNote)
  })

  it('shows nothing about assistant coaches before SQL75 is applied', async () => {
    db.user = 'u1'; db.failing = new Set(); db.tables = base()
    const html = await render()
    expect(html).not.toContain(th.teamStaff.invitesTitle)
    expect(html).not.toContain(th.teamStaff.familyTitle)
  })
})

describe('/team-members W1 fix F2 (sql/76)', () => {
  it('names a member with a private profile on the coach\'s roster through team_roster_names', async () => {
    db.user = 'u1'; db.failing = new Set()
    db.tables = { teams: [team], team_members: [{ id: 'm9', team_id: 'tm1', athlete_id: 'a-9', status: 'pending', invited_at: '2026-10-02', created_at: '2026-10-02' }], coach_attestations: [], athlete_profiles: [],
      team_roster_names: [{ team_id: 'tm1', athlete_id: 'a-9', display_name: 'น้องเก้า', position: 'MF' }] }
    expect(await render()).toContain('น้องเก้า')
  })
})

describe('/team-members: a coach\'s own team (sql/78, docs/coach-own-team-v1.md)', () => {
  const club = { id: 'c1', name: 'Lions', tournament_id: null, status: 'draft', kind: 'club', created_by: 'u1', created_at: '2026-10-13', tournaments: null }

  it('offers a coach with no team to create one, not "find a tournament"', async () => {
    db.user = 'u1'; db.failing = new Set()
    db.tables = { teams: [], team_members: [], coach_attestations: [], profiles: [{ id: 'u1', role: 'user', onboarding_persona: 'coach_organizer' }] }
    const html = await render()
    expect(html).toContain('สร้างทีมของฉัน')
    expect(html).not.toContain('ยังไม่มีทีม')
  })

  it('shows an own team as "my team" with invitations but no registration steps', async () => {
    db.user = 'u1'; db.failing = new Set()
    db.tables = { teams: [club], team_members: [], coach_attestations: [], profiles: [{ id: 'u1', role: 'user', onboarding_persona: 'coach_organizer' }] }
    const html = await render()
    expect(html).toContain('tm-chip is-club')
    expect(html).toContain('type="email"')
    expect(html).not.toContain('ส่งสมัครรายการ')
    expect(html).not.toContain('เก็บเป็นทีมของฉัน')
  })

  // Owner, 1 Jan 2027: one thing at a time. The card is the step; a second team and the email invitation wait folded.
  it('folds the email invitation and a second team once there is an own team', async () => {
    db.user = 'u1'; db.failing = new Set()
    const coach = { team_members: [], coach_attestations: [], profiles: [{ id: 'u1', role: 'user', onboarding_persona: 'coach_organizer' }] }
    db.tables = { ...coach, teams: [club] }
    const html = await render()
    const folds = html.split('<details').slice(1).filter(part => part.includes('tm-more')).map(part => part.split('</details>')[0])
    expect(folds.some(part => part.includes('type="email"') && !/^[^>]* open/.test(part))).toBe(true)
    expect(folds.some(part => part.includes(th.ownTeam.createAnother) && part.includes(th.ownTeam.namePlaceholder) && !/^[^>]* open/.test(part))).toBe(true)
    db.tables = { ...coach, teams: [] }
    expect(await render()).not.toContain('tm-more')
  })

  it('offers to keep an old tournament team as my team', async () => {
    db.user = 'u1'; db.failing = new Set()
    db.tables = { teams: [{ ...team, status: 'confirmed', kind: 'entry' }], team_members: [], coach_attestations: [], profiles: [{ id: 'u1', role: 'user', onboarding_persona: 'coach_organizer' }] }
    expect(await render()).toContain('เก็บเป็นทีมของฉัน')
  })

  it('shows an athlete the tournaments their coach entered them in, with a way out until submitted', async () => {
    db.user = 'u1'; db.failing = new Set()
    db.tables = {
      teams: [], team_members: [], coach_attestations: [],
      my_entry_rosters: [{ member_id: 'm1', team_id: 'e1', team_name: 'Lions', tournament_name: 'ศึกชิงถ้วย', start_date: '2026-10-24', athlete_id: 'u1', athlete_name: 'A', status: 'accepted', can_withdraw: true }],
    }
    const html = await render()
    expect(html).toContain('รายการที่โค้ชพาลงแข่ง')
    expect(html).toContain('ถอนตัวจากรายการนี้')
    expect(html).not.toContain('ยังไม่มีทีม')
  })
})

// Production test, 15 Oct 2026: the profile card said "send liverpool's roster", but the page
// opened on a newer own team with no send button, so the coach could not find it.
describe('/team-members opens on the team that needs the coach', () => {
  const ownTeam = { id: 'own1', name: 'TEST ทีมแรก', tournament_id: null, status: 'draft', kind: 'club', created_by: 'u1', created_at: '2026-10-14', tournaments: null }
  const entry = { ...team, id: 'lfc', name: 'liverpool', kind: 'entry', created_at: '2026-10-01' }
  const members = [
    { id: 'm1', team_id: 'lfc', athlete_id: 'a1', status: 'accepted', invited_at: '2026-10-02', created_at: '2026-10-02' },
    { id: 'm2', team_id: 'lfc', athlete_id: 'a2', status: 'pending', invited_at: '2026-10-02', created_at: '2026-10-02' },
  ]
  const seed = () => {
    db.user = 'u1'; db.failing = new Set()
    db.tables = { teams: [ownTeam, entry], team_members: members, coach_attestations: [], athlete_profiles: [] }
  }
  // The first form on the page is about this team: its name stands above the email field.
  const selected = (html: string) => html.match(/class="ui-eyebrow"[^>]*>([^<·]*)/)?.[1].trim()

  it('opens on the team the card named', async () => {
    seed()
    const html = await render({ team: 'lfc' })
    expect(selected(html)).toBe('liverpool')
    expect(html).toContain('ส่งสมัครรายการ')
  })

  it('without a team named, opens on the roster ready to send rather than the newest team', async () => {
    seed()
    const html = await render()
    expect(selected(html)).toBe('liverpool')
    expect(html).toContain('ส่งสมัครรายการ')
  })

  it('opens on the named one of two tournament teams', async () => {
    seed()
    db.tables.teams = [ownTeam, entry, { ...entry, id: 'other', name: 'everton' }]
    expect(selected(await render({ team: 'other' }))).toBe('everton')
  })

  it('ignores a team id that is not one of this coach\'s teams', async () => {
    seed()
    const html = await render({ team: 'someone-else' })
    expect(selected(html)).toBe('liverpool')
  })
})

describe('/team-members: the coach\'s own teams come first (owner, 31 Dec 2026)', () => {
  const club = { ...team, id: 'club1', name: 'ทีมถาวร', kind: 'club', tournament_id: null, tournaments: null }
  const entry = { ...team, id: 'entry1', name: 'ทีมแข่ง', kind: 'entry' }
  const page = async (teams: unknown[]) => {
    db.user = 'u1'
    db.tables = { teams: teams as Record<string, unknown>[], team_members: [], coach_attestations: [], profiles: [{ id: 'u1', onboarding_persona: 'coach_organizer' }] }
    return render()
  }
  it('shows the team and its invite link before the email form and the form for a new team', async () => {
    const html = await page([club])
    const at = ['href="/team-members/club1"', 'type="email"', 'id="create"'].map(part => html.indexOf(part))
    expect(at.every(index => index > -1)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(hrefs(html)).toContain('/team-members/club1?tab=squad#tp-join')
    expect(html).toContain('เชิญด้วยอีเมล')
    // An own team is never submitted to an organizer, so its form does not speak of submitting.
    expect(html).not.toContain('ส่งสมัครได้เมื่อ')
  })
  it('keeps a tournament team being registered on top, with its own form', async () => {
    const html = await page([club, entry])
    expect(html.indexOf('type="email"')).toBeLessThan(html.indexOf('href="/team-members/club1"'))
    expect(html.match(/type="email"/g)).toHaveLength(2)
    expect(hrefs(html)).not.toContain('/team-members/entry1?tab=squad#tp-join')
  })
})
