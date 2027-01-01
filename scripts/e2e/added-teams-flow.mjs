// End-to-end check of adding a team by name in a real browser (owner, 31 Dec 2026: "เริ่มส่วนที่ 2
// ผู้จัดเพิ่มทีมด้วยชื่อเองเลยครับ"; ADR-018 part 2). Same harness as score-flow.mjs. An organizer whose
// tournament has no team:
//   /dashboard → เพิ่มทีมด้วยชื่อ → types two names one after the other, the field empty and ready each time → a name already
//   there is refused → an answer lost on the way loses no team → a name is corrected → both teams play: a score is recorded → a team with a result cannot be
//   taken out, another can → with every place taken the field gives way to the edit page → before sql/133 the
//   app says it is not ready, and saves nothing.
// Every team is checked in the mock's rows; every step's page is audited with axe-core. See docs/e2e.md.
import { E2E_ORGANIZER } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const TOURNAMENT = '55555555-5555-4555-8555-555555555555'
const h = await createHarness({
  tournaments: [{ id: TOURNAMENT, name: 'ฟุตบอลเยาวชน ทดสอบ', status: 'open', organizer_id: E2E_ORGANIZER, fee: null, max_teams: 3, location: 'สนามทดสอบ', start_date: '2099-01-02', end_date: null, created_at: new Date().toISOString() }],
})
const { state, step, expect, go, visible, tap, audit } = h
const page = await h.signedIn(E2E_ORGANIZER)
const button = (name, exact = false) => page.getByRole('button', { name, exact })
const field = page.locator('#added-team-name')
const teams = () => state.tables.teams
const names = () => teams().map(row => row.name).join(', ')
const list = () => page.locator('.od-teams')
const add = async name => { await field.fill(name); await tap(button('เพิ่มทีม', true)) }

await step('from the dashboard to the tournament\'s teams, which are none yet', async () => {
  await go('/dashboard')
  await audit('/dashboard (one tournament, no teams)')
  await tap(page.getByRole('link', { name: 'เพิ่มทีมด้วยชื่อ', exact: true }))
  await visible('ยังไม่มีทีม เพิ่มทีมแรกได้ที่ช่องด้านบน')
  await audit('/dashboard/tournaments/[id]/teams (empty)')
})

await step('their own tournament page leads to their tools, not to entering a team', async () => {
  await go(`/tournaments/${TOURNAMENT}`)
  expect(await page.locator('a[href*="step=team"]').count() === 0, 'the organizer is asked to enter a team')
  await audit('/tournaments/[id] (its organizer)')
  await page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}tournament-organizer.png` })
  await tap(page.getByRole('link', { name: 'จัดการรายการนี้' }).last())
  await page.waitForURL(`**/dashboard/tournaments/${TOURNAMENT}/teams`)
})

await step('two names one after the other: confirmed at once, no coach, the field ready for the next', async () => {
  await add('โรงเรียนวัดใหม่ U13')
  await visible('เพิ่มทีม โรงเรียนวัดใหม่ U13 แล้ว')
  expect(await field.inputValue() === '', 'the field kept the name')
  expect(await field.evaluate(element => element === document.activeElement), 'the field lost the cursor')
  await field.pressSequentially('เสือน้อย')
  await field.press('Enter')
  await visible('เพิ่มทีม เสือน้อย แล้ว')
  await visible('ทีมทั้งหมด 2 จาก 3 ทีม')
  expect(teams().length === 2 && teams().every(row => row.status === 'confirmed' && row.created_by === null), JSON.stringify(teams()))
  expect(await list().getByText('ผู้จัดเพิ่ม').count() === 2, 'the teams are not marked')
  await audit('/dashboard/tournaments/[id]/teams (two teams)')
})

await step('a name that is there already is refused and stays in the field', async () => {
  await add('เสือน้อย')
  await visible('มีทีมชื่อนี้ในรายการแล้ว')
  expect(await field.inputValue() === 'เสือน้อย' && teams().length === 2, names())
})

await step('an answer lost on the way, then another name: two teams, and what is typed meanwhile stays', async () => {
  const tournament = state.tables.tournaments[0]
  tournament.max_teams = 8
  await page.route('**/added-teams', async route => { await route.fetch(); await route.abort() }, { times: 1 })
  await add('หายกลางทาง')
  await visible('ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง')
  let release
  const typed = new Promise(resolve => { release = resolve })
  await page.route('**/added-teams', async route => { await typed; await route.continue() }, { times: 1 })
  await add('ม้าลาย')
  await field.fill('ทีมต่อไป')
  release()
  await visible('เพิ่มทีม ม้าลาย แล้ว')
  expect(await field.inputValue() === 'ทีมต่อไป', `the field: ${await field.inputValue()}`)
  expect(names() === 'โรงเรียนวัดใหม่ U13, เสือน้อย, หายกลางทาง, ม้าลาย', names())
  tournament.max_teams = 3
  state.tables.teams = teams().slice(0, 2)
  await go(`/dashboard/tournaments/${TOURNAMENT}/teams`)
})

await step('a name is corrected in its place', async () => {
  await tap(button('แก้ชื่อ: เสือน้อย'))
  await page.getByLabel('ชื่อทีม: เสือน้อย').fill('เสือน้อย U13')
  await tap(button('บันทึกชื่อ'))
  await list().getByText('เสือน้อย U13', { exact: true }).waitFor()
  expect(names() === 'โรงเรียนวัดใหม่ U13, เสือน้อย U13', names())
})

await step('the two teams play: a score is recorded', async () => {
  await tap(page.getByRole('link', { name: 'บันทึกผลแข่ง' }))
  await tap(button('เพิ่มสกอร์ให้ เสือน้อย U13'))
  await tap(button('ตรวจก่อนบันทึก'))
  await tap(button('ยืนยันผลนี้'))
  await visible('บันทึกผลเรียบร้อย')
  expect(state.tables.match_results.length === 1, 'no result')
})

await step('a team with a result stays, one without is taken out', async () => {
  await go(`/dashboard/tournaments/${TOURNAMENT}/teams`)
  await add('ช้างศึก')
  await visible('ครบ 3 ทีมตามที่ตั้งไว้แล้ว')
  expect(await field.count() === 0, 'the field is still there')
  await audit('/dashboard/tournaments/[id]/teams (full)')
  const row = name => list().getByRole('listitem').filter({ hasText: name })
  await tap(row('เสือน้อย U13').getByRole('button', { name: 'เอาออก' }))
  await visible('เอาทีม เสือน้อย U13 ออกจากรายการนี้?')
  await audit('/dashboard/tournaments/[id]/teams (asking)')
  await tap(row('เสือน้อย U13').getByRole('button', { name: 'ยืนยัน' }))
  await visible('ทีมนี้มีผลแข่งที่บันทึกไว้ เอาออกไม่ได้')
  await tap(row('ช้างศึก').getByRole('button', { name: 'เอาออก' }))
  await tap(row('ช้างศึก').getByRole('button', { name: 'ยืนยัน' }))
  await visible('ทีมทั้งหมด 2 จาก 3 ทีม')
  await field.waitFor()
  expect(names() === 'โรงเรียนวัดใหม่ U13, เสือน้อย U13', names())
})

await step('before sql/133 the app says it is not ready, and saves nothing', async () => {
  state.beforeSql133 = true
  await add('ม้าขาว')
  await visible('ตอนนี้ยังเพิ่มทีมด้วยชื่อไม่ได้')
  expect(teams().length === 2, names())
})

await h.finish()
