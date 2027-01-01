// End-to-end check of recording a match in a real browser (owner, 31 Dec 2026: "เริ่มทำบันทึกแค่สกอร์เลยครับ";
// ADR-018 part 1). Same harness as registration-flow.mjs. An organizer, on /dashboard/results:
//   two teams with nobody in the app → + and − set the score, which is enough → the check says that nobody's
//   rating changes → recorded once with no athlete → the same teams again: the check shows the earlier result
//   and offers "same match" first, which records nothing → "another match" records it → somebody else records
//   in between: the confirm asks instead of recording twice → teams with athletes: naming is folded and
//   optional, a named goal is part of the score and − stops there → before sql/132 the app says a score alone
//   is not ready, and saves nothing.
// Every result is checked in the mock's rows; every step's page is audited with axe-core. See docs/e2e.md.
import { E2E_ATHLETE, E2E_ORGANIZER } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const TOURNAMENT = '55555555-5555-4555-8555-555555555555'
const id = n => `0000000${n}-0000-4000-8000-000000000000`
const [LIONS, TIGERS, EAGLES] = [id(1), id(2), id(3)]
const h = await createHarness({
  tournaments: [{ id: TOURNAMENT, name: 'ฟุตบอลเยาวชน ทดสอบ', status: 'open', organizer_id: E2E_ORGANIZER, fee: null, max_teams: 8, created_at: new Date().toISOString() }],
})
const { state, step, expect, go, visible, tap, audit } = h
const team = (teamId, name) => ({ id: teamId, name, tournament_id: TOURNAMENT, status: 'confirmed', kind: 'entry', created_by: null, created_at: new Date().toISOString() })
state.tables.teams = [team(LIONS, 'สิงโต'), team(TIGERS, 'เสือ')]
const page = await h.signedIn(E2E_ORGANIZER)
const button = (name, exact = false) => page.getByRole('button', { name, exact })
const more = async (name, times) => { for (let i = 0; i < times; i += 1) await tap(button(`เพิ่มสกอร์ให้ ${name}`)) }
const board = async () => (await page.locator('.mr-score').allInnerTexts()).join('–')
const results = () => state.tables.match_results
const open = () => go(`/dashboard/results?tournament=${TOURNAMENT}`)

await step('a score is enough: two teams with nobody in the app', async () => {
  await open()
  await visible('สองทีมนี้ยังไม่มีนักกีฬาที่ใส่ชื่อได้')
  expect(await button('ลดสกอร์ของ สิงโต').isDisabled(), '− works at 0')
  await more('สิงโต', 4)
  await tap(button('ลดสกอร์ของ สิงโต'))
  await more('เสือ', 1)
  expect(await board() === '3–1', `board: ${await board()}`)
  await audit('/dashboard/results (score)')
})

await step('the check says that nobody is rated, and it is recorded with no athlete', async () => {
  await tap(button('ตรวจก่อนบันทึก'))
  await visible('บันทึกเฉพาะสกอร์')
  await visible('ไม่มีใครได้หรือเสียคะแนนฝีมือจากนัดนี้')
  expect(results().length === 0, 'the check recorded something')
  await audit('/dashboard/results (check)')
  await tap(button('ยืนยันผลนี้'))
  await visible('บันทึกผลเรียบร้อย')
  const [row] = results()
  expect(results().length === 1 && row.team_a_score === 3 && row.team_b_score === 1 && row.performances.length === 0, JSON.stringify(results()))
})

await step('the same teams again: the earlier result is shown and "same match" records nothing', async () => {
  await tap(button('บันทึกนัดต่อไป'))
  await more('สิงโต', 3)
  await more('เสือ', 1)
  await tap(button('ตรวจก่อนบันทึก'))
  await visible(/สองทีมนี้มีผลที่บันทึกไว้แล้วเมื่อ \d\d:\d\d น\. \(3–1\)/)
  await audit('/dashboard/results (repeat)')
  await tap(button('นัดเดียวกัน ไม่ต้องบันทึก'))
  await visible('กด + และ −')
  expect(results().length === 1 && await board() === '0–0', `${results().length} results, board ${await board()}`)
})

await step('"another match" records the second one', async () => {
  await more('เสือ', 2)
  await tap(button('ตรวจก่อนบันทึก'))
  await visible('ถ้าผลเดิมใส่สกอร์ผิด กดยกเลิกผลเดิมในรายการด้านล่างก่อน')
  await tap(button('เป็นนัดใหม่ บันทึกเลย'))
  await visible('บันทึกผลเรียบร้อย')
  expect(results().length === 2 && results()[1].team_b_score === 2, JSON.stringify(results()))
})

await step('somebody else records in between: the confirm asks instead of recording twice', async () => {
  results().forEach(row => { row.created_at = new Date(Date.now() - 4 * 3600e3).toISOString() })
  await tap(button('บันทึกนัดต่อไป'))
  await more('สิงโต', 1)
  await tap(button('ตรวจก่อนบันทึก'))
  await button('ยืนยันผลนี้').waitFor()
  results().push({ ...results()[0], id: id(9), request_id: id(9), team_a_id: TIGERS, team_b_id: LIONS, team_a_score: 0, team_b_score: 1, created_at: new Date().toISOString() })
  await tap(button('ยืนยันผลนี้'))
  await visible(/บันทึกไว้แล้วเมื่อ \d\d:\d\d น\. \(1–0\)/)
  expect(results().length === 3, `${results().length} results`)
  // The page reads the list again after the answer, so it comes a moment after the message.
  await page.locator('.mr-history').getByText('เสือ 0 - 1 สิงโต').waitFor()
  await tap(button('กลับไปแก้'))
  expect(await board() === '1–0', `the score was lost: ${await board()}`)
})

await step('naming athletes is folded, optional and part of the score', async () => {
  state.tables.teams.push(team(EAGLES, 'อินทรี'))
  state.tables.team_members.push({ id: id(4), team_id: EAGLES, athlete_id: E2E_ATHLETE, status: 'accepted', created_at: new Date().toISOString() })
  // A ranked athlete is offered while their profile is public (sql/135).
  state.tables.athlete_profiles.find(row => row.user_id === E2E_ATHLETE).is_public = true
  state.tables.player_ranks.push({ id: id(5), player_id: E2E_ATHLETE, player_name: 'ทดสอบ อัตโนมัติ', sport: 'football', season: '2027', position: 'MF', pts: 1000 })
  state.tables.player_ratings.push({ id: id(6), player_rank_id: id(5), sport: 'football', season: '2027', power_rating: 1000, matches_played: 0 })
  await open()
  await tap(button('อินทรี', true))
  await tap(button('สิงโต', true))
  await more('อินทรี', 1)
  const goal = button('เพิ่มประตูให้ ทดสอบ อัตโนมัติ')
  expect(!await goal.isVisible(), 'the athletes are not folded')
  await tap(page.getByText('ใส่ชื่อนักกีฬา (ไม่บังคับ)'))
  await tap(goal)
  await visible('ระบุผู้ทำประตูแล้ว 1 จาก 1')
  expect(await board() === '1–0', `naming a goal already on the board changed it: ${await board()}`)
  await tap(goal)
  expect(await board() === '2–0' && await button('ลดสกอร์ของ อินทรี').isDisabled(), `board ${await board()}`)
  await audit('/dashboard/results (athletes)')
  await tap(button('ตรวจก่อนบันทึก'))
  await visible('ค่าด้านล่างคำนวณจากผลนี้')
  await tap(button('ยืนยันผลนี้'))
  await visible('บันทึกผลเรียบร้อย')
  const row = results().at(-1)
  expect(row.team_a_score === 2 && row.performances.length === 1 && row.performances[0].goals === 2, JSON.stringify(row))
})

await step('before sql/132 a score alone says it is not ready, and saves nothing', async () => {
  state.beforeSql132 = true
  const before = results().length
  await open()
  await tap(button('อินทรี', true))
  await tap(button('เสือ', true))
  await tap(button('ตรวจก่อนบันทึก'))
  await tap(button('ยืนยันผลนี้'))
  await visible('ตอนนี้ยังบันทึกแค่สกอร์ไม่ได้')
  expect(results().length === before, 'something was recorded')
})

await h.finish()
