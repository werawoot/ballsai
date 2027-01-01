// /today of a guardian and of a coach in a real browser (owner, 1 Jan 2027, from the approved pictures). It walks:
//   guardian: no child yet → waiting for the child → a team session asked about and answered there → the week, the
//   news and what comes next → two children → the team's data cannot be read, which is said.
//   coach: no team → a team nobody has joined → no session planned → today's session, its answers and the reminder →
//   it has started: attendance → a match another day → what else waits (a join request, attendance not taken).
// Every page is audited with axe-core and measured at three phone sizes. See docs/e2e.md.
import { bangkokToday, E2E_ATHLETE, E2E_COACH, E2E_GUARDIAN, E2E_NEW, E2E_ORGANIZER } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const t = state.tables
const TEAM = '99999999-9999-4999-8999-000000000001'
const midnight = Date.parse(`${bangkokToday()}T00:00:00+07:00`)
const iso = ms => new Date(ms).toISOString()
// Later today, and earlier today, whatever the clock says when this runs.
const later = () => iso(Math.min(Date.now() + 2 * 3600e3, midnight + 864e5 - 60e3)), earlier = () => iso(Math.max(Date.now() - 3600e3, midnight))
const day = n => iso(midnight + n * 864e5 + 9 * 3600e3)
const event = (n, starts_at, more = {}) => ({ id: `99999999-9999-4999-8999-00000000010${n}`, team_id: TEAM, kind: 'training', title: 'ซ้อมทีม', starts_at, location: 'สนามโรงเรียนเทศบาล 1', note: null, cancelled_at: null, reminded_at: null, ...more })
const member = athlete_id => ({ id: crypto.randomUUID(), team_id: TEAM, athlete_id, status: 'accepted', created_at: iso(Date.now()) })
const link = (id, athlete_id, status, display_name) => ({ id, guardian_id: E2E_GUARDIAN, athlete_id, status, requested_at: iso(Date.now()), consent_at: status === 'accepted' ? iso(Date.now()) : null, athlete_profiles: { display_name } })
const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor()
// The main button is above the bar on a phone of today and of some years ago, and nothing scrolls sideways.
const fits = async (page, label, button = page.locator('main .ui-btn-primary').first()) => {
  for (const [width, height] of [[390, 844], [375, 667], [320, 568]]) {
    await page.setViewportSize({ width, height })
    const bar = await page.locator('.bds-nav').boundingBox(), box = await button.boundingBox()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} at ${width}: scrolls sideways`)
    // The smallest phone may need a short scroll; the two others show it at once.
    expect(width === 320 || box.y + box.height <= bar.y, `${label} at ${width}×${height}: the main button is under the bar (${Math.round(box.y + box.height)} > ${Math.round(bar.y)})`)
    await page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}role-today-${label}-${width}.png`, fullPage: width === 320 })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.locator('main .ui-btn-primary').count() === 1, `${label}: not one main button`)
}
t.teams.push({ id: TEAM, name: 'ขอนแก่น U13', kind: 'club', tournament_id: null, created_by: E2E_COACH, status: 'draft', created_at: iso(Date.now()) })

const parent = await h.signedIn(E2E_GUARDIAN)
await step('a guardian without a child sees the first step, and then that the child has to accept', async () => {
  t.guardian_links = []
  await go('/today', parent)
  await heading(parent, 'เริ่มจากเชื่อมกับลูก')
  await audit('/today (guardian, no child)', parent)
  await fits(parent, 'guardian-start')
  t.guardian_links = [link('gl-1', E2E_ATHLETE, 'pending', null)]
  await go('/today', parent)
  await heading(parent, 'รอลูกกดรับคำขอ')
  const bar = parent.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link')
  expect(JSON.stringify(await bar.allInnerTexts()) === JSON.stringify(['วันนี้', 'ลูกของฉัน', 'รายการแข่ง', 'แจ้งเตือน', 'ของฉัน']), JSON.stringify(await bar.allInnerTexts()))
  expect(await bar.first().getAttribute('aria-current') === 'page', 'the first tab is not the current one')
})

await step('a team session waits for the answer: given there, kept, and said', async () => {
  t.guardian_links = [link('gl-1', E2E_ATHLETE, 'accepted', 'น้องภู')]
  const weekday = (new Date(midnight + 7 * 3600e3).getUTCDay() + 6) % 7
  t.training_enrollments = [{ id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-ball-mastery-01', weekdays: [weekday, (weekday + 2) % 7].sort(), start_date: iso(midnight + 7 * 3600e3 - 7 * 864e5).slice(0, 10), status: 'active', created_at: iso(Date.now()) }]
  t.training_checkins = [{ id: 'c1', enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: bangkokToday(), drills_done: 8, created_at: iso(Date.now()) }]
  t.team_members = [member(E2E_ATHLETE)]
  t.team_events = [event(1, later()), event(2, day(3), { kind: 'match', title: 'แข่งกับเทศบาล 2' })]
  state.news = [{ id: 'n1', team_name: 'ขอนแก่น U13', body: 'เสาร์นี้แข่งเช้า เตรียมน้ำกับชุดสีขาวมาด้วยนะครับ', created_at: iso(Date.now() - 3600e3), read_at: null }]
  await go('/today', parent)
  await heading(parent, 'น้องภู ซ้อมแล้ววันนี้')
  await visible('มีนัดทีมรอคุณตอบ 2 นัด', parent)
  await visible('น้องภู มาได้ไหม', parent)
  await visible(/สัปดาห์นี้ซ้อมเอง 1 จาก \d ครั้ง/, parent)
  await visible('น้องภู บันทึกเอง', parent)
  await visible(/เตรียมน้ำกับชุดสีขาว/, parent)
  await audit('/today (guardian, asked)', parent)
  await fits(parent, 'guardian-ask')
  await tap(parent.getByRole('button', { name: 'มาได้', exact: true }))
  await visible('แข่งกับเทศบาล 2', parent)
  expect(await parent.locator('main [role=status]').innerText().then(text => text.includes('มาได้')), 'the answer is not said')
  expect(t.team_event_responses.length === 1 && t.team_event_responses[0].answer === 'yes' && t.team_event_responses[0].athlete_id === E2E_ATHLETE, JSON.stringify(t.team_event_responses))
  await tap(parent.getByRole('button', { name: 'มาไม่ได้', exact: true }))
  await visible('ไม่มีอะไรที่คุณต้องทำ', parent)
  await visible('ตอบแล้ว: มาได้', parent)
  await visible('น้องภู · แข่งกับเทศบาล 2 · ตอบแล้ว: มาไม่ได้', parent)
  // A mistaken answer is still there, one tap from being changed.
  expect(await parent.locator('.rt-row[href="/guardian#me-events"]').count() === 2, 'an answered session has no way back')
  expect(t.team_event_responses.find(row => row.event_id === t.team_events[1].id)?.answer === 'no', JSON.stringify(t.team_event_responses))
  await audit('/today (guardian, nothing to do)', parent)
  await fits(parent, 'guardian-quiet')
})

await step('a session called off while the page was open is refused, and is asked about no more', async () => {
  t.team_event_responses = []
  t.team_events = [event(1, later())]
  await go('/today', parent)
  t.team_events[0].cancelled_at = iso(Date.now())
  await tap(parent.getByRole('button', { name: 'มาได้', exact: true }))
  await parent.locator('main [role=alert]').waitFor()
  await parent.getByRole('button', { name: 'มาได้', exact: true }).waitFor({ state: 'detached' })
  expect(t.team_event_responses.length === 0, 'an answer was kept')
})

await step("the team's sessions cannot be read: said at the top too, and the day is not called free", async () => {
  state.hubFails = true
  t.training_checkins = []; const kept = t.training_enrollments; t.training_enrollments = []
  await go('/today', parent)
  await heading(parent, 'วันนี้ของ น้องภู')
  await visible('ยังดูนัดของทีมไม่ได้ตอนนี้', parent)
  await parent.locator('main [role=alert]').waitFor()
  expect(await parent.getByText('ไม่มีอะไรที่คุณต้องทำ').count() === 0, 'an unread day is called empty')
  state.hubFails = false; t.training_enrollments = kept
  t.training_checkins = [{ id: 'c1', enrollment_id: 'e1', athlete_id: E2E_ATHLETE, session_date: bangkokToday(), drills_done: 8, created_at: iso(Date.now()) }]
})

await step('two children: a week each, by name', async () => {
  t.guardian_links.push(link('gl-2', E2E_NEW, 'accepted', 'น้องมิน'))
  await go('/today', parent)
  await heading(parent, 'วันนี้ของลูก ๆ')
  await visible('น้องภู ซ้อมแล้ววันนี้', parent)
  await visible('น้องมิน ยังไม่ได้เลือกโปรแกรมฝึก', parent)
  await audit('/today (guardian, two children)', parent)
  await fits(parent, 'guardian-two')
  await tap(parent.getByRole('link', { name: 'ดูพัฒนาการ', exact: false }).first())
  await parent.waitForURL(new RegExp(`/guardian/${E2E_ATHLETE}/progress$`))
})

const coach = await h.signedIn(E2E_COACH)
await step('a coach without a team sees the first step', async () => {
  const kept = t.teams; t.teams = []
  await go('/today', coach)
  await heading(coach, 'เริ่มจากสร้างทีมของคุณ')
  await audit('/today (coach, no team)', coach)
  await fits(coach, 'coach-start')
  await tap(coach.getByRole('link', { name: 'สร้างทีม', exact: true }))
  await coach.getByLabel('ชื่อทีม').waitFor()
  t.teams = kept
})

await step('a team nobody has joined is invited first; then comes the first session', async () => {
  t.team_members = []; t.team_events = []; t.team_event_responses = []
  await go('/today', coach)
  await visible('ชวนนักกีฬาเข้าทีมก่อน', coach)
  await fits(coach, 'coach-empty')
  // Somebody asks to join: letting them in comes before inviting more.
  t.team_join_requests = [{ id: crypto.randomUUID(), team_id: TEAM, athlete_id: E2E_ATHLETE, status: 'pending', created_at: iso(Date.now()) }]
  await go('/today', coach)
  await tap(coach.getByRole('link', { name: 'ดูคนที่ขอเข้าทีม 1 คน' }))
  await coach.waitForURL(url => new URL(url).hash === '#tp-requests')
  t.team_join_requests = []
  t.team_members = [member(E2E_ATHLETE), member(E2E_NEW), member(E2E_ORGANIZER)]
  await go('/today', coach)
  await visible('ยังไม่มีนัดต่อไป', coach)
  await audit('/today (coach, no session)', coach)
  await fits(coach, 'coach-none')
  const bar = await coach.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link').allInnerTexts()
  expect(JSON.stringify(bar) === JSON.stringify(['วันนี้', 'ทีม', 'แผนแข่ง', 'แจ้งเตือน', 'ของฉัน']), JSON.stringify(bar))
  await tap(coach.getByRole('link', { name: 'สร้างนัด', exact: true }))
  await coach.waitForURL(url => new URL(url).search === '?tab=events')
})

await step("today's session: who comes, and the ones who have not answered are reminded once", async () => {
  t.team_events = [event(1, later()), event(2, day(-2), { title: 'ซ้อมยิงประตู' })]
  t.team_event_responses = [{ event_id: t.team_events[0].id, athlete_id: E2E_ATHLETE, answer: 'yes' }]
  t.team_join_requests = [{ id: crypto.randomUUID(), team_id: TEAM, athlete_id: E2E_GUARDIAN, status: 'pending', created_at: iso(Date.now()) }]
  await go('/today', coach)
  await visible('ยังไม่ตอบ 2 คน จาก 3 คน', coach)
  await visible('ขอเข้าทีม 1 คน', coach)
  await visible('ยังไม่ได้เช็กชื่อ', coach)
  await audit('/today (coach, a session today)', coach)
  await fits(coach, 'coach-today')
  await tap(coach.getByRole('button', { name: 'เตือน 2 คนที่ยังไม่ตอบ', exact: true }))
  await coach.locator('main [role=status]').waitFor()
  expect(t.team_events[0].reminded_at, 'no reminder was sent')
  await go('/today', coach)
  await visible('ส่งเตือนไปแล้ว เตือนซ้ำได้หลังครบ 6 ชั่วโมง', coach)
  expect(await coach.getByRole('button', { name: /^เตือน/ }).count() === 0, 'a second reminder is offered')
  await tap(coach.getByRole('link', { name: /ขอเข้าทีม 1 คน/ }))
  await coach.waitForURL(url => new URL(url).search === '?tab=squad' && new URL(url).hash === '#tp-requests')
})

await step('once it has started the button is attendance, and then it is over', async () => {
  t.team_join_requests = []
  t.team_events = [event(1, earlier())]
  await go('/today', coach)
  await heading(coach, 'วันนี้ซ้อมทีม')
  await visible('เริ่มแล้ว เหลือเช็กชื่อ', coach)
  await fits(coach, 'coach-started')
  t.team_event_attendance = [E2E_ATHLETE, E2E_NEW, E2E_ORGANIZER].map(athlete_id => ({ event_id: t.team_events[0].id, athlete_id, present: athlete_id !== E2E_NEW }))
  await go('/today', coach)
  await visible('เช็กชื่อแล้ว มา 2 คน', coach)
  await visible('สร้างนัดใหม่', coach)
})

await step('a day without a session looks to the next match', async () => {
  t.team_events = [event(3, day(3), { kind: 'match', title: 'แข่งกับเทศบาล 2' })]
  // A newer team: the match is planned with the team that plays it.
  t.teams.push({ id: '99999999-9999-4999-8999-000000000002', name: 'เชียงใหม่ U15', kind: 'club', tournament_id: null, created_by: E2E_COACH, status: 'draft', created_at: iso(Date.now() + 1000) })
  await go('/today', coach)
  await heading(coach, 'วันนี้ไม่มีนัดทีม')
  await visible('งานที่ค้างทำครบแล้ว', coach)
  await visible('มาได้ 0 · มาไม่ได้ 0 · ยังไม่ตอบ 3', coach)
  await visible('นัดต่อไป', coach)
  await audit('/today (coach, next match)', coach)
  await fits(coach, 'coach-match')
  await tap(coach.getByRole('link', { name: 'จัดแผนแข่ง', exact: true }))
  await coach.waitForURL(url => new URL(url).pathname === '/match-plan' && new URL(url).searchParams.get('team') === TEAM)
  await visible(/ขอนแก่น U13/, coach)
})

await h.finish()
