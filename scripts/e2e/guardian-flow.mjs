// End-to-end check of a guardian's page in a real browser (owner, 1 Jan 2027: the easiest-first rule). Same harness as
// athlete-flow.mjs. It walks:
//   no child yet: the form is the page → a wrong email is refused beside the button → the request is sent, and the page
//   is the child's at once, with what the child does next → taken back and sent again → the child
//   accepts → the child's name, their week and their progress come first, the form folded → a second child can still be
//   asked, and a linked one is not asked again → unlinking brings the form back.
// Every write is checked in the mock's rows; every page is audited with axe-core. See docs/e2e.md.
import { E2E_ATHLETE, E2E_GUARDIAN } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const page = await h.signedIn(E2E_GUARDIAN)
state.tables.guardian_links = []
const link = () => state.tables.guardian_links[0]
const email = page.getByLabel('อีเมลบัญชีนักกีฬา')
const heading = name => page.getByRole('heading', { level: 1, name, exact: true })
const send = async address => {
  await email.fill(address)
  await page.getByRole('checkbox').check()
  await tap(page.getByRole('button', { name: 'ส่งคำขอเชื่อมบัญชี' }))
}
// On the screen and above the bar at the bottom, not only in the page.
const inSight = locator => locator.evaluate(element => { const box = element.getBoundingClientRect(); return box.top >= 0 && box.bottom <= window.innerHeight - 70 })
const shot = name => page.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}guardian-${name}.png`, fullPage: true })

await step('with no child yet the form is the page, and a wrong email is refused beside the button', async () => {
  await go('/guardian')
  await heading('เชื่อมกับบัญชีของลูก').waitFor()
  await audit('/guardian (no child)')
  await send('nobody@example.com')
  await visible('ไม่พบบัญชีนักกีฬาตามอีเมลนี้')
  expect(await inSight(page.locator('main [role=alert]')), 'the refusal is off the screen')
  expect(await email.inputValue() === 'nobody@example.com' && !link(), 'the email was lost, or a link was made')
})

await step('the request is sent: the page is the child\'s at once and says what the child does', async () => {
  await send('e2e-athlete@example.com')
  await heading('ลูกของฉัน').waitFor()
  await visible(/ให้ลูกเปิด DOENSAI ด้วยบัญชีของลูก/)
  expect(link().status === 'pending' && state.tables.guardian_links.length === 1, JSON.stringify(state.tables.guardian_links))
  expect(await inSight(page.locator('main [role=status]')), 'what was done is off the screen')
  expect(!await email.isVisible(), 'the form is still open')
  const text = new URL(await page.getByRole('link', { name: 'ส่งลิงก์ให้ลูกทาง LINE' }).getAttribute('href')).searchParams.get('text')
  expect(/\/guardian\?openExternalBrowser=1$/.test(text), text)
  await audit('/guardian (waiting)')
  await shot('waiting')
})

await step('a request sent to the wrong account is taken back, the profile stays as it was, and the form is there again', async () => {
  const profile = state.tables.athlete_profiles.find(row => row.user_id === E2E_ATHLETE)
  const wasPublic = profile.is_public
  profile.is_public = true
  await tap(page.getByRole('button', { name: 'ยกเลิกคำขอ', exact: true }))
  await visible(/ยกเลิกคำขอนี้ไหม/)
  expect(link().status === 'pending', 'one tap took it back')
  await audit('/guardian (cancel?)')
  await shot('cancel')
  await tap(page.getByRole('button', { name: 'ยืนยัน', exact: true }))
  await visible(/ยกเลิกคำขอแล้ว/)
  await email.waitFor()
  expect(link().status === 'revoked' && profile.is_public === true, JSON.stringify([link(), profile.is_public]))
  expect(await inSight(page.locator('main [role=status]')), 'what was done is off the screen')
  profile.is_public = wasPublic
  await send('e2e-athlete@example.com')
  await heading('ลูกของฉัน').waitFor()
  expect(link().status === 'pending' && state.tables.guardian_links.length === 1, 'not asked again')
})

await step('the child accepts while this page still says waiting: cancelling ends nothing and says so', async () => {
  const child = await h.signedIn(E2E_ATHLETE)
  await go('/guardian', child)
  await tap(child.getByRole('button', { name: 'รับคำขอ' }))
  await visible('เชื่อมบัญชีผู้ปกครองแล้ว', child)
  expect(link().status === 'accepted', link().status)
  await child.context().close()
  await tap(page.getByRole('button', { name: 'ยกเลิกคำขอ', exact: true }))
  await tap(page.getByRole('button', { name: 'ยืนยัน', exact: true }))
  await visible(/ลูกกดรับคำขอแล้ว/)
  await page.getByRole('button', { name: 'ยกเลิกการเชื่อมบัญชี', exact: true }).waitFor()
  expect(link().status === 'accepted' && await inSight(page.locator('.gp-alert')), 'the link was ended, or the reason is off the screen')
  await shot('accepted-meanwhile')
})

await step('the child comes first: name, this week, and one button to their progress', async () => {
  const day = back => new Date(Date.now() + 7 * 3600e3 - back * 864e5).toISOString().slice(0, 10)
  state.tables.training_checkins = [1, 3, 9].map(back => ({ id: crypto.randomUUID(), enrollment_id: 'old', athlete_id: E2E_ATHLETE, session_date: day(back) }))
  await go('/guardian')
  await visible('7 วันนี้ซ้อม 2 ครั้ง')
  const open = page.getByRole('link', { name: 'ดูพัฒนาการ' })
  expect(await inSight(open), 'the way to the child is below the first screen')
  expect(!await email.isVisible(), 'the form is open')
  await audit('/guardian (a child)')
  await shot('child')
  await tap(open)
  await page.waitForURL(`**/guardian/${E2E_ATHLETE}/progress`)
  state.tables.training_checkins = []
})

await step('another child can still be asked for', async () => {
  await go('/guardian')
  await tap(page.getByText('เชื่อมลูกอีกคน', { exact: true }))
  await send('e2e-new@example.com')
  await visible('นักกีฬาต้องทำ onboarding ก่อนจึงเชื่อมบัญชีได้')
  expect(state.tables.guardian_links.length === 1, 'a link was made')
})

await step('asking again for a linked child says so, and the link stays', async () => {
  await send('e2e-athlete@example.com')
  await visible('บัญชีนี้เชื่อมกับคุณอยู่แล้ว ไม่ต้องส่งคำขอซ้ำ')
  expect(state.tables.guardian_links.length === 1 && link().status === 'accepted', JSON.stringify(state.tables.guardian_links))
  expect(await inSight(page.locator('.gp-alert')), 'the refusal is off the screen')
  await shot('already-linked')
})

await step('unlinking the only child brings the form back', async () => {
  await tap(page.getByRole('button', { name: 'ยกเลิกการเชื่อมบัญชี', exact: true }))
  await tap(page.getByRole('button', { name: 'ยืนยัน', exact: true }))
  await heading('เชื่อมกับบัญชีของลูก').waitFor()
  expect(link().status === 'revoked' && await email.isVisible(), 'the form is not back')
  expect(await inSight(page.locator('main [role=status]')), 'what was done is off the screen')
})

await h.finish()
