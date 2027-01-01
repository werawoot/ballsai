// Three separate consents (sql/138, owner 1 Jan 2027), walked on a phone-sized screen with a version of the words switched on.
// The words here are made up: the real ones live in the database only. Same harness as athlete-flow.mjs. It walks:
//   a guardian reads three boxes, ticks two → the words change meanwhile, so they read again → the child accepts → the child
//   has a height field, no public switch → the guardian gives public on its own → the child opens the profile → health is
//   taken back: the height goes, the profile stays → public is taken back: closed → the session asks nothing about effort;
//   an adult gives health alone, and opening the profile is recorded as the consent.
import { bangkokToday, E2E_ATHLETE, E2E_GUARDIAN } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const words = mark => Object.fromEntries(['th', 'en'].map(lang => [lang, Object.fromEntries([['training', 'เรื่องที่หนึ่ง'], ['health', 'เรื่องที่สอง'], ['public', 'เรื่องที่สาม']].map(([purpose, title]) => [purpose, { title, body: `ข้อความทดสอบ ${mark} ของ${title} ยาวพอที่จะขึ้นบรรทัดใหม่บนจอโทรศัพท์ เพื่อดูว่าอ่านง่ายหรือไม่` }]))]))
state.consentVersion = { version: 'test-1', texts: words('ฉบับแรก') }
state.tables.guardian_links = []
const child = state.tables.athlete_profiles.find(row => row.user_id === E2E_ATHLETE)
Object.assign(child, { birth_date: `${Number(bangkokToday().slice(0, 4)) - 13}-01-01`, height_cm: null, is_public: false, guardian_consent_at: null })
const open = () => state.tables.consent_records.filter(row => !row.withdrawn_at).map(row => `${row.purpose}:${row.version}`).sort().join(' ')
const shot = (name, tab) => tab.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}consent-${name}.png`, fullPage: true })

const mum = await h.signedIn(E2E_GUARDIAN)
const kid = await h.signedIn(E2E_ATHLETE)
const send = mum.getByRole('button', { name: 'ส่งคำขอเชื่อมบัญชี' })
const box = name => mum.getByRole('checkbox', { name })
const choice = (name, tab = mum) => tab.getByRole('group', { name, exact: true })
const unfold = () => tap(mum.locator('summary', { hasText: 'ความยินยอม' }))
const yes = (tab = mum) => tap(tab.getByRole('button', { name: 'ยืนยัน', exact: true }))

await step('three boxes, none ticked; only the first is needed', async () => {
  await go('/guardian', mum)
  await mum.getByLabel('อีเมลบัญชีนักกีฬา').fill('e2e-athlete@example.com')
  expect(await mum.getByRole('checkbox').count() === 3 && await mum.getByRole('checkbox', { checked: true }).count() === 0, 'not three empty boxes')
  await box(/เรื่องที่สอง/).check()
  expect(await send.isDisabled(), 'sent without the first box')
  await box(/เรื่องที่หนึ่ง/).check()
  expect(await send.isEnabled(), 'the first box is not enough')
  await audit('/guardian (three boxes)', mum)
  await shot('boxes', mum)
})

await step('the words changed while the page was open: nothing is sent, and the new words wait with empty boxes', async () => {
  state.consentVersion = { version: 'test-2', texts: words('ฉบับใหม่') }
  await tap(send)
  await visible('ข้อความความยินยอมเพิ่งเปลี่ยน อ่านข้อความใหม่แล้วเลือกอีกครั้ง', mum)
  await visible(/ข้อความทดสอบ ฉบับใหม่/, mum)
  expect(await mum.getByRole('checkbox', { checked: true }).count() === 0 && state.tables.guardian_links.length === 0, 'the old ticks were kept, or a link was made')
  await box(/เรื่องที่หนึ่ง/).check()
  await box(/เรื่องที่สอง/).check()
  await tap(send)
  await visible(/ให้ลูกเปิด DOENSAI ด้วยบัญชีของลูก/, mum)
  expect(open() === 'health:test-2 training:test-2', open())
})

await step('the child accepts: a height can be typed, the public switch still waits for its own consent', async () => {
  await go('/guardian', kid)
  await tap(kid.getByRole('button', { name: 'รับคำขอ' }))
  await visible('เชื่อมบัญชีผู้ปกครองแล้ว', kid)
  await go('/profile/edit', kid)
  await kid.getByLabel(/ส่วนสูง/).fill('152')
  await tap(kid.getByRole('button', { name: 'บันทึก', exact: true }))
  await visible('บันทึกข้อมูลแล้ว', kid)
  expect(child.height_cm === 152, `the height is ${child.height_cm}`)
  await visible(/เปิดสาธารณะได้ เมื่อผู้ปกครองที่เชื่อมบัญชียินยอม/, kid)
  expect(await kid.getByRole('switch').isDisabled(), 'the switch is open')
  // The guardian is linked, so the next step is theirs: the child gets the link to send, not a page with nothing on it.
  expect(await kid.getByRole('button', { name: 'ส่งลิงก์ให้ผู้ปกครอง' }).count() === 1 && await kid.getByRole('link', { name: 'ไปหน้าผู้ปกครอง' }).count() === 0, 'no way to ask the guardian')
  await audit('/profile/edit (a child, health given)', kid)
  await shot('child-edit', kid)
})

await step('the guardian gives the third one on its own, and the child opens the profile', async () => {
  await go('/guardian', mum)
  await unfold()
  await audit('/guardian (consents of a child)', mum)
  await shot('card', mum)
  await tap(choice('เรื่องที่สาม').getByRole('button', { name: 'ยินยอม', exact: true }))
  await choice('เรื่องที่สาม').getByText('ให้ความยินยอมแล้ว').waitFor()
  expect(open() === 'health:test-2 public:test-2 training:test-2' && child.is_public === false, open())
  await go('/profile/edit', kid)
  await tap(kid.getByRole('switch'))
  await tap(kid.getByRole('button', { name: 'บันทึก', exact: true }))
  await visible('บันทึกข้อมูลแล้ว', kid)
  expect(child.is_public === true, 'not open')
})

await step('health is taken back after a question: the height goes at once, the profile stays open', async () => {
  await tap(choice('เรื่องที่สอง').getByRole('button', { name: 'ถอนความยินยอม' }))
  await visible(/จะถูกลบทันที และเอากลับมาไม่ได้/, mum)
  expect(child.height_cm === 152, 'one tap took it back')
  await shot('take-back', mum)
  await yes()
  await choice('เรื่องที่สอง').getByRole('button', { name: 'ยินยอม', exact: true }).waitFor()
  expect(child.height_cm === null && child.is_public === true && open() === 'public:test-2 training:test-2', `${child.height_cm} ${child.is_public} ${open()}`)
})

await step('public is taken back: closed at once', async () => {
  await tap(choice('เรื่องที่สาม').getByRole('button', { name: 'ถอนความยินยอม' }))
  await yes()
  await choice('เรื่องที่สาม').getByRole('button', { name: 'ยินยอม', exact: true }).waitFor()
  expect(child.is_public === false && open() === 'training:test-2', open())
  await go('/profile/edit', kid)
  expect(await kid.getByLabel(/ส่วนสูง/).count() === 0, 'the height is still asked')
  await visible(/กรอกส่วนสูงได้ เมื่อผู้ปกครองที่เชื่อมบัญชียินยอม/, kid)
})

// One set done, then finished early: the fastest way to the last screen of a session.
const finishSession = async () => {
  const day = new Date(Date.parse(`${bangkokToday()}T00:00:00Z`))
  state.tables.training_checkins = []
  state.tables.training_enrollments = [{ id: 'e1', athlete_id: E2E_ATHLETE, program_id: 'u10-foundation-01', weekdays: [(day.getUTCDay() + 6) % 7, (day.getUTCDay() + 2) % 7].sort(), start_date: bangkokToday(), status: 'active', created_at: bangkokToday() }]
  await go('/training/u10-foundation-01/session', kid)
  await tap(kid.getByRole('button', { name: 'เริ่มฝึก', exact: true }))
  await tap(kid.getByRole('button', { name: 'ทำเสร็จแล้ว' }))
  await tap(kid.getByRole('button', { name: 'จบการฝึกตอนนี้' }))
  await kid.getByRole('button', { name: 'บันทึกการฝึก', exact: true }).waitFor()
}

await step('without the consent a session is saved and asks nothing about how hard it felt', async () => {
  await finishSession()
  expect(await kid.locator('.gd-effort').count() === 0, 'it asks')
  await tap(kid.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await visible('ซ้อมเสร็จแล้ว!', kid)
  expect(state.tables.training_checkins.length === 1 && state.tables.training_checkins[0].effort === null, JSON.stringify(state.tables.training_checkins))
  expect(await kid.getByRole('link', { name: 'อยากบันทึกว่าซ้อมเหนื่อยแค่ไหนด้วย' }).count() === 0, 'a child is offered what only a guardian gives')
})

await step('an adult is offered it once the session is saved, and gives it alone', async () => {
  child.birth_date = '1995-05-05'
  await finishSession()
  expect(await kid.locator('.gd-effort').count() === 0, 'it asks')
  await tap(kid.getByRole('button', { name: 'บันทึกการฝึก', exact: true }))
  await tap(kid.getByRole('link', { name: 'อยากบันทึกว่าซ้อมเหนื่อยแค่ไหนด้วย' }))
  await kid.waitForURL('**/profile/edit#health')
  await audit('/profile/edit (an adult)', kid)
  await shot('adult-edit', kid)
  await tap(choice('เรื่องที่สอง', kid).getByRole('button', { name: 'ยินยอม', exact: true }))
  await kid.getByLabel(/ส่วนสูง/).waitFor()
  expect(state.tables.consent_records.some(row => row.given_by === E2E_ATHLETE && row.purpose === 'health' && !row.withdrawn_at), 'not recorded as their own')
  await finishSession()
  expect(await kid.locator('.gd-effort').count() === 1, 'it does not ask after the consent')
})

await step('an adult opening the profile is the consent, and closing it takes it back', async () => {
  const mine = () => state.tables.consent_records.filter(row => row.given_by === E2E_ATHLETE && row.purpose === 'public' && !row.withdrawn_at).length
  await go('/profile/edit', kid)
  await visible('เปิดโปรไฟล์สาธารณะ คือยินยอมตามข้อความนี้ ปิดได้ทุกเมื่อ', kid)
  for (const count of [1, 0]) {
    await tap(kid.getByRole('switch'))
    await tap(kid.getByRole('button', { name: 'บันทึก', exact: true }))
    await visible('บันทึกข้อมูลแล้ว', kid)
    expect(child.is_public === Boolean(count) && mine() === count, `${child.is_public} ${mine()}`)
  }
})

await h.finish()
