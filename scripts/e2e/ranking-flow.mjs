// End-to-end check that the ranking follows the profile (sql/135, 1 Jan 2027). Same harness as athlete-flow.mjs.
// It walks:
//   an athlete opens their profile → a visitor sees them on /ranking and opens their page → the athlete closes it →
//   the visitor's next look no longer has them, although both pages were kept a moment ago → the athlete is told why
//   and taken to the switch → their guardian still sees the real card → opened again they are back → the guardian
//   takes the consent back and they are gone at once.
// The mock applies the read rules of sql/135 to player_ranks. See docs/e2e.md.
import { E2E_ATHLETE, E2E_GUARDIAN } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const NAME = 'ทดสอบ อัตโนมัติ', RANK = '00000000-0000-4000-8000-000000000005'
const profile = state.tables.athlete_profiles.find(row => row.user_id === E2E_ATHLETE)
state.tables.player_ranks.push({ id: RANK, player_id: E2E_ATHLETE, player_name: NAME, team: 'สิงโต', province: 'กรุงเทพมหานคร', sport: 'football', season: '2027', position: 'MF', pts: 1040, ovr: 61, rank_change: 0 })
state.tables.player_ratings.push({ id: '00000000-0000-4000-8000-000000000006', player_rank_id: RANK, player_id: E2E_ATHLETE, sport: 'football', season: '2027', power_rating: 1040, matches_played: 1, wins: 1, draws: 0, losses: 0, goals: 1, assists: 0, clean_sheets: 0, mvps: 0 })

const visitor = await h.guest()
const athlete = await h.signedIn(E2E_ATHLETE)
const shot = (tab, name) => tab.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}ranking-${name}.png` })
const listed = async tab => (await h.mainText(tab)).includes(NAME)
const looks = async () => { await go('/ranking', visitor); const inTable = await listed(visitor); await go(`/players/${RANK}`, visitor); return { inTable, page: new URL(visitor.url()).pathname } }
// The switch in the app, and the save beside it.
const turn = async on => {
  await go('/profile/edit', athlete)
  const toggle = athlete.getByRole('switch', { name: 'โปรไฟล์สาธารณะ' })
  expect(await toggle.getAttribute('aria-checked') === String(!on), 'the switch does not show what is saved')
  await tap(toggle)
  const told = athlete.waitForResponse(response => response.url().endsWith('/api/profile/visibility'))
  await tap(athlete.getByRole('button', { name: 'บันทึก' }).last())
  expect((await told).status() === 200, 'the public pages were not told')
  expect(profile.is_public === on, `saved as ${profile.is_public}`)
}

// It starts closed: opening it clears what an earlier flow left in the public pages.
await step('the athlete opens the profile: a visitor sees them, and opens their page', async () => {
  await turn(true)
  const seen = await looks()
  expect(seen.inTable && seen.page === `/players/${RANK}`, JSON.stringify(seen))
})

await step('the athlete sees their place', async () => {
  await go('/ranking', athlete)
  await visible('อันดับของฉัน', athlete)
})

await step('the athlete closes the profile: the next look of a visitor has neither', async () => {
  await turn(false)
  const seen = await looks()
  expect(!seen.inTable && seen.page === '/athletes', JSON.stringify(seen))
})

await step('the athlete is told why they have no place, and is taken to the switch', async () => {
  await go('/ranking', athlete)
  await visible('โปรไฟล์คุณเป็นส่วนตัว ชื่อจึงไม่ขึ้นในอันดับ', athlete)
  expect(!await listed(athlete), 'their own name is still in the table')
  await audit('/ranking (private profile)', athlete)
  await shot(athlete, 'hidden')
  await tap(athlete.getByRole('link', { name: /ดูการตั้งค่า/ }))
  await athlete.waitForURL(/\/profile\/edit#privacy$/)
  const toggle = athlete.getByRole('switch', { name: 'โปรไฟล์สาธารณะ' })
  await toggle.waitFor()
  await athlete.waitForTimeout(500)
  expect(await toggle.evaluate(element => { const box = element.getBoundingClientRect(); return box.top >= 0 && box.bottom <= window.innerHeight - 70 }), 'the switch is off the screen')
  await shot(athlete, 'switch')
})

await step('their guardian still sees the real card, without a place', async () => {
  const guardian = await h.signedIn(E2E_GUARDIAN)
  await go(`/players/${RANK}`, guardian)
  const text = await h.mainText(guardian)
  expect(text.includes(NAME) && !text.includes('STARTER') && !text.includes('ดูในตารางอันดับ'), text.slice(0, 300))
  expect(await guardian.locator('.pp-rank, .pp-rank-link').count() === 0, 'a place in a table they are not in')
  await guardian.context().close()
})

await step('opened again, they are back at once', async () => {
  await turn(true)
  const seen = await looks()
  expect(seen.inTable && seen.page === `/players/${RANK}`, JSON.stringify(seen))
})

await step('the guardian takes the consent back: gone at once', async () => {
  const guardian = await h.signedIn(E2E_GUARDIAN)
  await go('/guardian', guardian)
  const done = guardian.waitForResponse(response => response.url().includes('/api/guardian-links/') && response.request().method() === 'DELETE')
  await tap(guardian.getByRole('button', { name: 'ยกเลิกการเชื่อมบัญชี', exact: true }))
  await tap(guardian.getByRole('button', { name: 'ยืนยัน', exact: true }))
  expect((await done).status() === 200 && profile.is_public === false, 'the consent was not taken back')
  const seen = await looks()
  expect(!seen.inTable && seen.page === '/athletes', JSON.stringify(seen))
})

await h.finish()
