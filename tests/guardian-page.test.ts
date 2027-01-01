import { createElement, type ComponentType, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'

const db = vi.hoisted(() => ({ persona: 'guardian' as string | null, links: [] as Record<string, unknown>[], asking: [] as Record<string, unknown>[], sessions: [] as string[], reads: 0, events: null as Record<string, unknown>[] | null, news: null as Record<string, unknown>[] | null, plans: null as Record<string, unknown>[] | null, notes: null as Record<string, unknown>[] | null, minutes: null as Record<string, unknown>[] | null, staff: null as Record<string, unknown>[] | null,
  // my_team_hub (sql/92) as a test sets it; null: built from the lists above, as the function
  // builds it from the ten functions it wraps.
  hub: null as Record<string, unknown> | null,
  // my_team_hub fails (a timeout, say): the page has no team data to show.
  hubFails: false }))
function fakeClient() {
  const from = (table: string) => {
    const builder: Record<string, unknown> = {}
    let column = ''
    for (const name of ['select', 'gte', 'in', 'order', 'range', 'limit']) builder[name] = () => builder
    builder.eq = (name: string) => { if (name.endsWith('_id')) column = name; return builder }
    builder.maybeSingle = async () => ({ data: table === 'profiles' ? { onboarding_persona: db.persona } : null, error: null })
    builder.then = (resolve: (value: unknown) => unknown) => {
      if (table === 'training_checkins') db.reads += 1
      const data = table === 'training_checkins' ? db.sessions.map(athlete_id => ({ athlete_id })) : table !== 'guardian_links' ? [] : column === 'athlete_id' ? db.asking : db.persona === 'guardian' ? db.links : []
      return Promise.resolve({ data, error: null }).then(resolve)
    }
    return builder
  }
  // The page reads its children's team data only through my_team_hub (sql/92); the other
  // names answer for any component that still calls a function on its own.
  const rpc = async (name: string) => {
    if (name === 'my_team_hub' && db.hubFails) return { data: null, error: { code: '57014', message: 'timeout' } }
    if (name === 'my_team_hub') return { data: db.hub ?? { events: db.events ?? [], news: db.news ?? [], plans: db.plans ?? [], notes: db.notes ?? [], minutes: db.minutes ?? [], team_staff: db.staff ?? [] }, error: null }
    const rows = ({ my_upcoming_team_events: db.events, my_team_announcements: db.news, my_team_training_plans: db.plans, my_coach_notes: db.notes, my_match_minutes: db.minutes, my_team_staff: db.staff } as Record<string, Record<string, unknown>[] | null>)[name] ?? null
    return rows ? { data: rows, error: null } : { data: null, error: { code: 'PGRST202', message: 'missing' } }
  }
  return { from, rpc, auth: { getUser: async () => ({ data: { user: { id: 'me', email: 'parent@example.com' } } }) } }
}
vi.mock('@supabase/ssr', () => ({ createServerClient: () => fakeClient() }))
vi.mock('next/headers', () => ({ cookies: () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`redirect ${to}`) },
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => '/guardian',
}))
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'th',
  getTranslations: async (namespace?: string) => createTranslator({ locale: 'th', messages: th, namespace } as never),
}))

import GuardianPage from '@/app/guardian/page'

// UX report 8, mockup 5: the page says what it is for in the first line, in plain words.
const render = async (page: () => Promise<ReactElement>) => renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>, { locale: 'th', messages: th, timeZone: 'Asia/Bangkok' } as never, await page()))
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

describe('/guardian heading', () => {
  it('says "เชื่อมกับบัญชีของลูก" and what it gives the parent', async () => {
    const page = text(await render(GuardianPage as never))
    expect(page).toContain('เชื่อมกับบัญชีของลูก')
    expect(page).toContain('ดูความก้าวหน้าของลูกได้ หลังลูกกดยอมรับ')
  })
  it('has no decorative English label or the old vague title', async () => {
    const page = text(await render(GuardianPage as never))
    expect(page).not.toContain('FAMILY SUPPORT')
    expect(page).not.toContain('ผู้ปกครองดูแลเส้นทาง')
  })
  it('goes back to ของฉัน', async () => {
    const page = text(await render(GuardianPage as never))
    expect(page).toContain('ของฉัน')
  })
})

describe('/guardian with a child linked (owner, 1 Jan 2027)', () => {
  const row = (status: string, kid = 'kid') => ({ id: `l-${kid}`, athlete_id: kid, status, requested_at: '2026-10-01', athlete_profiles: { display_name: 'ปาล์ม', is_public: false, athlete_progress: null, athlete_badges: null } })
  it("is the child's page: their name first, then the team's news, the form last", async () => {
    db.links = [row('accepted')]; db.sessions = ['kid', 'kid']
    db.news = [{ id: 'n1', team_name: 'ขอนแก่น U13', body: 'งดซ้อมวันเสาร์ ฝนตก', created_at: '2026-10-12T09:00:00Z', read_at: null }]
    const page = text(await render(GuardianPage as never))
    db.links = []; db.news = null; db.sessions = []
    expect(page).toContain(th.guardianPage.titleLinked)
    expect(page).not.toContain('เชื่อมกับบัญชีของลูก')
    expect(page).toContain('7 วันนี้ซ้อม 2 ครั้ง')
    const order = ['ปาล์ม', 'งดซ้อมวันเสาร์ ฝนตก', th.guardianPage.linkAnother].map(part => page.indexOf(part))
    expect(order.every(at => at > -1) && order.join() === [...order].sort((a, b) => a - b).join()).toBe(true)
  })
  it('counts the week of every child in one read, and reads nothing when no child is linked', async () => {
    db.links = [row('accepted'), row('accepted', 'kid2'), row('pending', 'kid3')]; db.sessions = ['kid2', 'kid', 'kid2', 'kid2']; db.reads = 0
    const page = text(await render(GuardianPage as never))
    expect(page).toContain('7 วันนี้ซ้อม 1 ครั้ง')
    expect(page).toContain('7 วันนี้ซ้อม 3 ครั้ง')
    expect(db.reads).toBe(1)
    db.links = [row('pending')]; db.sessions = []; db.reads = 0
    await render(GuardianPage as never)
    db.links = []
    expect(db.reads).toBe(0)
  })
  it('shows the level, points and badges as PostgREST sends them: one object, since the key is the athlete', async () => {
    const athlete_progress = { xp_total: 120, current_level: 2 }
    for (const sent of [athlete_progress, [athlete_progress]]) {
      db.links = [{ ...row('accepted'), athlete_profiles: { display_name: 'ปาล์ม', is_public: false, athlete_progress: sent, athlete_badges: [{ badge_key: 'rookie' }] } }]
      const page = text(await render(GuardianPage as never))
      expect(page).toMatch(new RegExp(`${th.guardianPage.level} +2 .*${th.guardianPage.xp} +120 .*${th.guardianPage.badges} +1`))
    }
    db.links = []
  })
  it('keeps the first line of linking while the child has not answered', async () => {
    db.links = [row('pending')]
    const page = text(await render(GuardianPage as never))
    db.links = []
    expect(page).toContain(th.guardianPage.titleLinked)
    expect(page).toContain(th.guardianPage.sub)
  })
})

// The link a guardian sends by LINE opens here in the child's own account.
describe('/guardian for a child who was asked', () => {
  it('is about the request, not about linking a child', async () => {
    db.persona = 'athlete'; db.asking = [{ id: 'l', status: 'pending', requested_at: '2026-10-01', athlete_profiles: null }]
    const page = text(await render(GuardianPage as never))
    db.persona = 'guardian'; db.asking = []
    expect(page).toContain(th.guardianPage.titleAsked)
    expect(page).toContain(th.guardianPage.subAsked)
    expect(page).not.toContain(th.guardianPage.title)
  })
})

// A child who came here from joining a team (TeamGate.tsx) goes back to it; any other address is ignored.
describe('/guardian?next', () => {
  const open = (next: string) => render((() => (GuardianPage as never as (props: unknown) => Promise<ReactElement>)({ searchParams: Promise.resolve({ next }) })) as never)
  it('goes straight back to the team when no request waits', async () => {
    db.persona = 'athlete'
    await expect(open('/join/abc?ask=1')).rejects.toThrow('redirect /join/abc?ask=1')
    await expect(open('/team-members')).rejects.toThrow('redirect /team-members')
    for (const other of ['https://example.com', '//example.com/join/', '/admin']) expect(text(await open(other))).toContain(th.guardianPage.notGuardian.body)
    db.persona = 'guardian'
  })
  it('a guardian stays on their page', async () => {
    expect(text(await open('/join/abc'))).toContain('เชื่อมกับบัญชีของลูก')
  })
})

// Chrome test, 8 Oct 2026: someone who chose another role landed here and was told to "เริ่ม
// onboarding ใหม่" with nothing to press. They get one button that lets them choose again.
describe('/guardian for someone who did not choose ผู้ปกครอง', () => {
  it('says who the page is for and gives a button to change role, with no English', async () => {
    db.persona = 'athlete'
    const html = await render(GuardianPage as never)
    db.persona = 'guardian'
    expect(text(html)).toContain(th.guardianPage.notGuardian.body)
    expect(html).toMatch(/<a[^>]*href="\/welcome\?again=1"[^>]*>[^<]*เปลี่ยนบทบาท/)
    expect(text(html)).not.toMatch(/onboarding/i)
  })
  it('a guardian does not see it', async () => {
    const html = await render(GuardianPage as never)
    expect(html).not.toContain('/welcome?again=1')
  })
})

describe('/guardian team events (sql/70)', () => {
  it("lists a child's upcoming event with its own answer buttons", async () => {
    db.persona = 'guardian'
    db.events = [{ event_id: 'e1', team_id: 't1', team_name: 'ขอนแก่น U13', kind: 'match', title: 'นัดกระชับมิตร', starts_at: '2026-10-18T02:00:00Z', location: null, note: null, athlete_id: 'child', athlete_name: 'ปาล์ม', answer: null }]
    const html = await render(GuardianPage as () => Promise<ReactElement>)
    db.events = null
    expect(html).toContain('นัดกระชับมิตร')
    expect(html).toContain('สำหรับ ปาล์ม')
    expect(html).toContain(th.teamEvents.yes)
  })

  it('reads the event and news a test hands my_team_hub (sql/92) directly', async () => {
    db.persona = 'guardian'
    db.hub = {
      events: [{ event_id: 'e1', team_id: 't1', team_name: 'ขอนแก่น U13', kind: 'match', title: 'นัดกระชับมิตร', starts_at: '2026-10-18T02:00:00Z', location: null, note: null, athlete_id: 'child', athlete_name: 'ปาล์ม', answer: null }],
      news: [{ id: 'n1', team_name: 'ขอนแก่น U13', body: 'งดซ้อมวันเสาร์ ฝนตก', created_at: '2026-10-12T09:00:00Z', read_at: null }],
    }
    const html = await render(GuardianPage as () => Promise<ReactElement>)
    db.hub = null
    expect(html).toContain('นัดกระชับมิตร')
    expect(html).toContain('สำหรับ ปาล์ม')
    expect(html).toContain('งดซ้อมวันเสาร์ ฝนตก')
  })

  it('says the team data could not be loaded when my_team_hub fails, instead of showing nothing', async () => {
    db.persona = 'guardian'
    db.events = [{ event_id: 'e1', team_id: 't1', team_name: 'ขอนแก่น U13', kind: 'match', title: 'นัดกระชับมิตร', starts_at: '2026-10-18T02:00:00Z', location: null, note: null, athlete_id: 'child', athlete_name: 'ปาล์ม', answer: null }]
    db.hubFails = true
    const failed = await render(GuardianPage as () => Promise<ReactElement>)
    db.hubFails = false
    const loaded = await render(GuardianPage as () => Promise<ReactElement>)
    db.events = null
    expect(failed).toContain(th.teamRoster.loadFailed)
    expect(failed).not.toContain('นัดกระชับมิตร')
    expect(loaded).not.toContain(th.teamRoster.loadFailed)
    expect(loaded).toContain('นัดกระชับมิตร')
  })

  it('shows no event section before SQL70 is applied', async () => {
    db.events = null
    expect(await render(GuardianPage as () => Promise<ReactElement>)).not.toContain(th.teamEvents.myTitle)
  })
})

describe('/guardian team announcements (sql/71)', () => {
  it("shows a message from the child's team", async () => {
    db.persona = 'guardian'
    db.news = [{ id: 'n1', team_name: 'ขอนแก่น U13', body: 'งดซ้อมวันเสาร์ ฝนตก', created_at: '2026-10-12T09:00:00Z', read_at: null }]
    const html = await render(GuardianPage as () => Promise<ReactElement>)
    db.news = null
    expect(html).toContain('งดซ้อมวันเสาร์ ฝนตก')
    expect(html).toContain('ทีม ขอนแก่น U13')
  })
})

describe('/guardian team training plan (sql/72)', () => {
  it("shows the child's team plan for this week", async () => {
    const { weekStartOf, weekdayOf } = await import('@/lib/team-training')
    db.persona = 'guardian'
    db.plans = [{ team_id: 't1', team_name: 'ขอนแก่น U13', week_start: weekStartOf(Date.now()), days: [{ day: weekdayOf(Date.now()), title: 'บอลติดเท้า', blocks: [{ drill: null, name: 'เลี้ยงบอลผ่านกรวย', minutes: 15, load: 2 }] }] }]
    const html = await render(GuardianPage as () => Promise<ReactElement>)
    db.plans = null
    expect(html).toContain(th.teamTraining.myTitle)
    expect(html).toContain('เลี้ยงบอลผ่านกรวย')
  })
})

describe('/guardian coach notes (sql/73)', () => {
  it("shows every note about the child, who it is about, and lets the guardian delete or report it", async () => {
    db.persona = 'guardian'
    db.notes = [{ id: 'n1', team_name: 'ขอนแก่น U13', athlete_id: 'child', athlete_name: 'ปาล์ม', category: 'technical', body: 'รับบอลเท้าซ้ายดีขึ้น', created_at: '2026-10-10T03:00:00Z', expires_at: '2027-10-10T03:00:00Z', reported: false }]
    const html = await render(GuardianPage as () => Promise<ReactElement>)
    db.notes = null
    expect(html).toContain(th.coachNotes.myTitle)
    expect(html).toContain('เกี่ยวกับ ปาล์ม')
    expect(html).toContain('รับบอลเท้าซ้ายดีขึ้น')
    expect(html).toContain(th.coachNotes.report)
    expect(html).toContain('ลบเองวันที่ 10/10/2027')
  })
})

describe('/guardian minutes played (sql/74)', () => {
  it("shows the child's season minutes labelled as the coach's record", async () => {
    db.persona = 'guardian'
    db.minutes = [{ team_id: 't1', team_name: 'ขอนแก่น U13', athlete_id: 'child', athlete_name: 'ปาล์ม', matches: 3, starts: 2, minutes: 130 }]
    const html = await render(GuardianPage as () => Promise<ReactElement>)
    db.minutes = null
    expect(html).toContain('130 นาที · 3 นัด · ตัวจริง 2')
    expect(html).toContain(th.matchMinutes.source)
    expect(html).toContain('ปาล์ม')
  })
})


describe('/guardian team staff (sql/75)', () => {
  it("shows every adult on the child's team staff, head coach first", async () => {
    db.persona = 'guardian'
    db.staff = [{ team_id: 't1', team_name: 'ขอนแก่น U13', name: 'โค้ชเล็ก', is_head: false }, { team_id: 't1', team_name: 'ขอนแก่น U13', name: 'โค้ชใหญ่', is_head: true }]
    const html = await render(GuardianPage as () => Promise<ReactElement>)
    db.staff = null
    expect(html).toContain(th.teamStaff.familyTitle)
    expect(html.indexOf('โค้ชใหญ่')).toBeLessThan(html.indexOf('โค้ชเล็ก'))
    expect(html).toContain(th.teamStaff.familyNote)
  })
})
