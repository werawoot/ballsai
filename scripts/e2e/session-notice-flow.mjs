// A team session and its bells in a real browser (owner, 2 Jan 2027: tell the team when a session is made or cancelled; sql/140).
// The coach makes one → the guardian finds it under the bell, opens it and answers → the coach cancels it → the guardian and the
// athlete are told. Who is told, and that it happens once, is the database's (sql/checks/140-sandbox-test.mjs). See docs/e2e.md.
import { bangkokToday, E2E_ATHLETE, E2E_COACH, E2E_GUARDIAN } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const t = state.tables
const TEAM = '99999999-9999-4999-8999-000000000001', now = new Date().toISOString()
t.teams.push({ id: TEAM, name: 'ขอนแก่น U13', kind: 'club', tournament_id: null, created_by: E2E_COACH, status: 'draft', created_at: now })
t.team_members = [{ id: crypto.randomUUID(), team_id: TEAM, athlete_id: E2E_ATHLETE, status: 'accepted', created_at: now }]
t.guardian_links = [{ id: 'gl-1', guardian_id: E2E_GUARDIAN, athlete_id: E2E_ATHLETE, status: 'accepted', requested_at: now, consent_at: now, athlete_profiles: { display_name: 'น้องภู' } }]
const nextWeek = new Date(Date.parse(`${bangkokToday()}T12:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10)
// On a phone: the list fits, and the bell is not drawn like another one.
const list = async (page, label) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} at ${width}: scrolls sideways`)
    await page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}session-notice-${label}-${width}.png` })
  }
  await page.setViewportSize({ width: 390, height: 844 })
}

const coach = await h.signedIn(E2E_COACH), parent = await h.signedIn(E2E_GUARDIAN)
await step('the coach makes a session, and the guardian opens it from the bell and answers', async () => {
  await go(`/team-members/${TEAM}?tab=events`, coach)
  await tap(coach.getByRole('button', { name: 'สร้างนัด' }))
  await coach.getByLabel('วันที่').fill(nextWeek)
  await coach.getByLabel('สถานที่', { exact: false }).fill('สนามโรงเรียนเทศบาล 1')
  await tap(coach.getByRole('button', { name: 'บันทึกนัด', exact: true }))
  await visible('บันทึกนัดแล้ว นักกีฬาและผู้ปกครองเห็นแล้ว', coach)
  await go('/notifications', parent)
  await visible('ทีม ขอนแก่น U13 มีนัดใหม่: ซ้อมทีม', parent)
  await audit('/notifications (a new session)', parent)
  await list(parent, 'new')
  await tap(parent.getByRole('link', { name: /มีนัดใหม่/ }))
  await parent.waitForURL(url => new URL(url).pathname === '/guardian' && new URL(url).hash === '#me-events')
  await tap(parent.getByRole('button', { name: 'มาได้', exact: true }))
  await visible('ตอบแล้ว: มาได้', parent)
  expect(t.team_event_responses[0]?.answer === 'yes', 'the answer was not kept')
  expect(t.notifications.find(row => row.user_id === E2E_GUARDIAN).read_at, 'an opened bell is still unread')
})

await step('the coach cancels it, and the guardian and the athlete are told', async () => {
  await go(`/team-members/${TEAM}?tab=events`, coach)
  await tap(coach.getByRole('button', { name: 'ยกเลิกนัดนี้', exact: true }))
  await tap(coach.getByRole('group', { name: 'ยกเลิกนัดนี้ใช่ไหม' }).getByRole('button').first())
  await visible('ยกเลิกนัดแล้ว', coach)
  const athlete = await h.signedIn(E2E_ATHLETE)
  for (const page of [parent, athlete]) {
    await go('/notifications', page)
    await visible('ทีม ขอนแก่น U13 ยกเลิกนัด: ซ้อมทีม', page)
    await visible(/ไม่ต้องไปแล้ว/, page)
    expect(await page.getByText('มีนัดใหม่').count() === 0, 'a bell still asks for an answer to a cancelled session')
    expect(await page.locator('.nt-item').first().locator('.nt-icon.is-cancelled').count() === 1, 'a cancelled session is drawn like another one')
  }
  await audit('/notifications (a cancelled session)', parent)
  await list(parent, 'cancelled')
  await tap(athlete.getByRole('link', { name: /ยกเลิกนัด/ }))
  await athlete.waitForURL(url => new URL(url).pathname === '/team-members')
})

await h.finish()
