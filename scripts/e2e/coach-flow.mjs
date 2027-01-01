// End-to-end check of a coach's own team in a real browser (owner, 15 Nov 2026: the plan's item 5,
// "the coach pages, as the athlete flow does"). Same harness as athlete-flow.mjs. It walks:
//   a coach makes a team with no tournament → the team page and its join link → an athlete opens
//   the link and asks to join → the coach accepts → the athlete is on the roster → the coach
//   deletes the team by typing its name.
// Every write is checked in the mock's rows; every page is audited with axe-core. See docs/e2e.md.
import { E2E_ATHLETE, E2E_COACH } from './mock-supabase.mjs'
import { createHarness } from './harness.mjs'

const h = await createHarness()
const { state, step, expect, go, visible, tap, audit } = h
const coach = await h.signedIn(E2E_COACH)
const TEAM_NAME = 'ทีมทดสอบ อัตโนมัติ'
let teamPath = ''
let joinToken = ''

await step('a coach makes a team of their own, with no tournament', async () => {
  await go('/team-members')
  await audit('/team-members (coach, no team yet)')
  await coach.getByLabel('ชื่อทีม').fill(TEAM_NAME)
  await tap(coach.getByRole('button', { name: 'สร้างทีม', exact: true }))
  await coach.waitForURL(/\/team-members\/[0-9a-f-]{36}$/, { timeout: 15000 })
  teamPath = new URL(coach.url()).pathname
  const teams = state.tables.teams.filter(row => row.created_by === E2E_COACH)
  expect(teams.length === 1 && teams[0].name === TEAM_NAME && teams[0].kind === 'club' && teams[0].tournament_id === null, `teams: ${JSON.stringify(teams)}`)
  expect(teamPath.endsWith(teams[0].id), `landed on ${teamPath}`)
})

await step('the team page shows the team and a join link', async () => {
  await visible(TEAM_NAME, coach)
  await visible('ยังไม่มีคำขอ ส่งลิงก์ด้านล่างให้นักกีฬาเพื่อเริ่ม', coach)
  const url = await coach.getByLabel('ลิงก์ขอเข้าทีม').inputValue()
  joinToken = url.match(/([0-9a-f]{32})/)?.[1] ?? ''
  expect(joinToken && state.tables.team_join_links.some(row => row.token === joinToken && row.open), `join link: ${url}`)
  await audit(`${teamPath} (coach)`, coach)
})

await step('the coach\'s home and team list lead to the join link in one tap', async () => {
  for (const [path, name] of [['/profile', 'ชวนนักกีฬา'], ['/team-members', 'ชวนนักกีฬาด้วยลิงก์หรือ LINE']]) {
    await go(path, coach)
    await tap(coach.getByRole('link', { name, exact: true }))
    await coach.waitForURL(url => new URL(url).pathname === teamPath && new URL(url).search === '?tab=squad' && new URL(url).hash === '#tp-join', { timeout: 15000 })
    await visible('ส่งเข้า LINE', coach)
  }
})

await step('with a team, a second one and the email invitation wait folded; the link to create one opens it', async () => {
  await go('/team-members', coach)
  const name = coach.getByLabel('ชื่อทีม'), email = coach.getByLabel('อีเมลที่นักกีฬาใช้สมัคร')
  expect(!await name.isVisible() && !await email.isVisible(), 'a form is open')
  await tap(coach.getByText('เชิญด้วยอีเมล', { exact: true }))
  await email.waitFor()
  await audit('/team-members (coach, own team)', coach)
  await go('/profile', coach)
  await tap(coach.locator('a[href="/team-members#create"]'))
  await name.waitFor()
})

await step('the coach\'s home reads clearly, and so does the button that downloads their data', async () => {
  await go('/profile', coach)
  // White on the dark card: axe cannot measure text over a gradient, and it was navy on navy (25 Dec 2026).
  expect(await coach.locator('#rh-title').evaluate(title => getComputedStyle(title).color) === 'rgb(255, 255, 255)', 'the heading is dark on a dark card')
  await visible('ดาวน์โหลดบัญชีและโปรไฟล์ (JSON)', coach)
  await audit('/profile (coach)', coach)
})

const athlete = await h.signedIn(E2E_ATHLETE)

// The age step before joining (ADR-017 decision 24, sql/134): one question at a time, and nothing sent until it is answered.
const profile = state.tables.athlete_profiles.find(row => row.user_id === E2E_ATHLETE)
const guardianLink = state.tables.guardian_links.find(row => row.athlete_id === E2E_ATHLETE)
const before = { born: profile.birth_date, link: guardianLink.status }
// What was sent to the coach, as the app itself sends it: once, whatever steps came before.
const asked = []
athlete.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/team-join') asked.push(request.postData()) })
const startAgain = () => { asked.length = 0; state.tables.team_join_requests = []; profile.birth_date = null }
const shot = name => athlete.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}join-${name}.png`, fullPage: true })

await step('the link asks for a birth date first; under 11 a guardian confirms', async () => {
  profile.birth_date = null
  guardianLink.status = 'revoked'
  await go(`/join/${joinToken}?ask=1`, athlete)
  await visible('เหลือแค่วันเกิดของคุณ', athlete)
  await audit('/join/[token] (birth date)', athlete)
  await shot('birth-date')
  await athlete.getByLabel('วันเกิด').fill(`${new Date().getFullYear() - 8}-01-01`)
  await tap(athlete.getByRole('button', { name: 'ขอเข้าทีม', exact: true }))
  await visible('ให้ผู้ปกครองยืนยันก่อน', athlete)
  await audit('/join/[token] (guardian first)', athlete)
  await shot('guardian')
  await tap(athlete.getByRole('button', { name: 'ผู้ปกครองส่งคำขอแล้ว' }))
  await visible(/ยังไม่เห็นคำขอ/, athlete)
  guardianLink.status = 'pending'
  await tap(athlete.getByRole('button', { name: 'ผู้ปกครองส่งคำขอแล้ว' }))
  await visible('ดูคำขอของผู้ปกครอง', athlete)
  expect(!asked.length && !state.tables.team_join_requests.length, 'a request was sent before the guardian confirmed')
  expect(profile.birth_date?.endsWith('-01-01'), `the birth date saved is ${profile.birth_date}`)
})

await step('accepting the guardian leads back to the team, and the request is sent once', async () => {
  await tap(athlete.getByRole('link', { name: 'ดูคำขอของผู้ปกครอง' }))
  await athlete.waitForURL('**/guardian?next=*')
  await tap(athlete.getByRole('button', { name: 'รับคำขอ' }))
  await tap(athlete.getByRole('link', { name: 'เข้าทีมต่อ' }))
  await visible(/ส่งคำขอแล้ว รอโค้ช/, athlete)
  expect(asked.length === 1 && state.tables.team_join_requests.length === 1, `sent ${asked.length} times`)
  // Back to the page of before: nothing waits for an answer any more, so it goes straight on.
  await go(`/guardian?next=${encodeURIComponent(`/join/${joinToken}`)}`, athlete)
  await athlete.waitForURL(`**/join/${joinToken}`)
  expect(guardianLink.status === before.link, `the link is ${guardianLink.status}`)
})

await step('back from signing in with no birth date: it is asked, then the request is sent once', async () => {
  startAgain()
  await go(`/join/${joinToken}?ask=1`, athlete)
  await athlete.getByLabel('วันเกิด').fill('1990-01-01')
  await tap(athlete.getByRole('button', { name: 'ขอเข้าทีม', exact: true }))
  await visible(/ส่งคำขอแล้ว รอโค้ช/, athlete)
  await athlete.waitForTimeout(500)
  expect(asked.length === 1, `sent ${asked.length} times`)
  startAgain()
  profile.birth_date = before.born
})

await step('an athlete opens the link and asks to join', async () => {
  await go(`/join/${joinToken}`, athlete)
  await visible(TEAM_NAME, athlete)
  await audit('/join/[token]', athlete)
  await tap(athlete.getByRole('button', { name: 'ขอเข้าทีม', exact: true }))
  for (let waited = 0; !state.tables.team_join_requests.length && waited < 10000; waited += 100) await athlete.waitForTimeout(100)
  const requests = state.tables.team_join_requests.filter(row => row.athlete_id === E2E_ATHLETE)
  expect(requests.length === 1 && requests[0].status === 'pending', `requests: ${JSON.stringify(requests)}`)
})

await step('asking again changes nothing', async () => {
  await go(`/join/${joinToken}`, athlete)
  // Wait for the app's own answer, so a click that errors or does nothing fails here.
  const answer = athlete.waitForResponse(response => new URL(response.url()).pathname === '/api/team-join' && response.request().method() === 'POST', { timeout: 10000 })
  await tap(athlete.getByRole('button', { name: 'ขอเข้าทีม', exact: true }))
  const body = await (await answer).json().catch(() => null)
  expect(body?.data === 'already_requested', `the app answered ${JSON.stringify(body)}`)
  expect(state.tables.team_join_requests.filter(row => row.athlete_id === E2E_ATHLETE).length === 1, 'a second request was written')
})

await step('a coach accepting somebody who cannot join yet is not told why', async () => {
  profile.birth_date = null
  await go(teamPath, coach)
  await tap(coach.getByRole('button', { name: 'รับเข้าทีม', exact: true }))
  await visible(/นักกีฬาคนนี้ยังเข้าทีมไม่ได้/, coach)
  expect(!state.tables.team_members.length, 'the athlete is on the roster')
  profile.birth_date = before.born
})

await step('the coach accepts, and the athlete is on the roster', async () => {
  await go(teamPath, coach)
  await visible('ทดสอบ อัตโนมัติ', coach)
  await tap(coach.getByRole('button', { name: 'รับเข้าทีม', exact: true }))
  // The answer stays once the page is read again and the request has left the list (26 Dec 2026).
  await visible('คำขอเข้าทีม (0)', coach)
  expect(await coach.getByText('รับ ทดสอบ อัตโนมัติ เข้าทีมแล้ว').isVisible(), 'the coach\'s answer went away with the request')
  const members = state.tables.team_members.filter(row => row.athlete_id === E2E_ATHLETE && row.status === 'accepted')
  expect(members.length === 1, `members: ${JSON.stringify(state.tables.team_members)}`)
  expect(state.tables.team_join_requests[0].status === 'accepted', `the request is ${state.tables.team_join_requests[0].status}`)
  await go(`${teamPath}?tab=squad`, coach)
  await visible('ยังไม่มีคำขอ ส่งลิงก์ด้านล่างให้นักกีฬาเพื่อเริ่ม', coach)
  await audit(`${teamPath} (coach, one member)`, coach)
})

// The five parts of the team page (T85, owner 31 Dec 2026): each one tap away, by the address too.
const tab = name => coach.getByRole('navigation', { name: 'ส่วนของหน้าทีม' }).getByRole('link', { name, exact: true })
const heading = name => coach.getByRole('heading', { name, level: 2 })

await step('with a player and nobody waiting, the team opens on its sessions; every part is one tap away, with no request', async () => {
  await go(teamPath, coach)
  await visible('+ สร้างนัด', coach)
  const requests = []
  // A font the browser had not needed until now is not the app asking for data.
  const count = request => { if (request.resourceType() !== 'font') requests.push(request.url()) }
  coach.on('request', count)
  for (const [name, title] of [['นักกีฬา', 'สถิติทีม'], ['แผนซ้อม', 'แผนซ้อมทีม'], ['บันทึก', 'โน้ตโค้ชรายคน'], ['จัดการ', 'ทีมงาน'], ['นัดหมาย', 'ประกาศถึงทีม']]) {
    await tap(tab(name))
    await heading(title).waitFor({ timeout: 2000 })
    expect(await coach.locator('.tp-part:visible').count() === 1, `more than one part shows with ${name}`)
    expect(await tab(name).getAttribute('aria-current') === 'page', `${name} is not marked as the open part`)
  }
  // Announcements stand below the sessions: one tap from the top of the part, clear of the tabs.
  await tap(coach.locator('a[href="#tp-news"]'))
  const [title, bar] = await Promise.all([heading('ประกาศถึงทีม'), coach.locator('.tp-tabs')].map(item => item.boundingBox()))
  expect(title.y >= bar.y + bar.height, `the heading is under the tabs: ${title.y} < ${bar.y + bar.height}`)
  coach.off('request', count)
  expect(requests.length === 0, `changing the part asked for ${requests.join(' ')}`)
})

await step('after the jump to the announcements, Back from another page shows the team again', async () => {
  await tap(coach.getByRole('link', { name: 'ทีมของฉัน' }).first())
  await coach.waitForURL(url => new URL(url).pathname === '/team-members', { timeout: 15000 })
  await visible('ชวนนักกีฬาด้วยลิงก์หรือ LINE', coach)
  await coach.goBack()
  await heading('ประกาศถึงทีม').waitFor({ timeout: 10000 })
})

await step('what was typed stays while the coach looks at another part, and a reload opens the same part', async () => {
  const draft = coach.locator('[data-part=events] textarea')
  await draft.fill('พรุ่งนี้ใส่เสื้อสีเขียว')
  await tap(tab('นักกีฬา'))
  await heading('สถิติทีม').waitFor()
  await tap(tab('นัดหมาย'))
  expect(await draft.inputValue() === 'พรุ่งนี้ใส่เสื้อสีเขียว', 'the draft was lost')
  await tap(tab('บันทึก'))
  h.expectLoad()
  await coach.reload({ waitUntil: 'networkidle' })
  await heading('โน้ตโค้ชรายคน').waitFor()
  for (const part of ['events', 'plan', 'notes', 'manage']) {
    await go(`${teamPath}?tab=${part}`, coach)
    await audit(`${teamPath}?tab=${part} (coach)`, coach)
  }
})

await step('saving after a change of tab reads the page once, stays in place and keeps what is typed elsewhere', async () => {
  await go(teamPath, coach)
  const draft = coach.locator('[data-part=events] textarea')
  await draft.fill('เอาน้ำมาเองด้วยนะครับ')
  await tap(tab('นักกีฬา'))
  const close = coach.getByRole('button', { name: 'ปิดรับคำขอ', exact: true })
  await tap(coach.getByText('ตั้งค่าลิงก์', { exact: true }))
  await close.waitFor()
  await coach.evaluate(() => window.scrollTo(0, 200))
  const reads = []
  const count = request => { if (request.headers().rsc && !request.headers()['next-router-prefetch'] && new URL(request.url()).pathname === teamPath) reads.push(request.url()) }
  coach.on('request', count)
  await tap(close)
  await coach.getByRole('button', { name: 'เปิดรับคำขอ', exact: true }).waitFor({ timeout: 10000 })
  await coach.waitForTimeout(1000)
  coach.off('request', count)
  expect(reads.length === 1, `the page was read ${reads.length} times`)
  expect(await coach.evaluate(() => window.scrollY) >= 150, 'the page jumped to its top')
  // A closed link is not sent to anybody; taking requests again brings the buttons back.
  const line = coach.getByRole('link', { name: 'ส่งเข้า LINE', exact: true })
  expect(await line.count() === 0, 'a closed link can be sent')
  await tap(coach.getByRole('button', { name: 'เปิดรับคำขอ', exact: true }))
  await line.waitFor()
  await tap(tab('นัดหมาย'))
  expect(await draft.inputValue() === 'เอาน้ำมาเองด้วยนะครับ', 'the draft was lost')
})

await step('a link to a heading opens the part that holds it, and any part prints the team sheet', async () => {
  await go('/team-members', coach) // a link is opened from another page
  await go(`${teamPath}#tp-join`, coach)
  await visible('ส่งเข้า LINE', coach)
  await go(`${teamPath}?tab=plan`, coach)
  await coach.emulateMedia({ media: 'print' })
  const sheet = coach.locator('#team-sheet')
  expect(await sheet.isVisible() && (await sheet.boundingBox()).height > 60, 'the print has no team sheet')
  await coach.emulateMedia({ media: null })
})

await step('the coach picks what to record, sees that form alone, and a half-written note stays', async () => {
  await go(`${teamPath}?tab=notes`, coach)
  const pick = name => coach.getByRole('group', { name: 'เลือกสิ่งที่จะบันทึก' }).getByRole('button', { name, exact: true })
  const note = coach.locator('[data-part=notes] textarea')
  await note.fill('รับบอลเท้าซ้ายดีขึ้น')
  await coach.screenshot({ path: `${process.env.E2E_OUT || '.e2e-out/'}records-notes.png`, fullPage: true })
  for (const [name, title] of [['นาทีลงเล่น', 'นาทีลงเล่น'], ['ทักษะ', 'ประเมินทักษะ']]) {
    await tap(pick(name))
    await heading(title).waitFor()
    expect(await coach.locator('.tp-record:visible').count() === 1, `more than one form with ${name}`)
    await audit(`${teamPath}?tab=notes (${name})`, coach)
  }
  await tap(pick('โน้ต'))
  expect(await note.inputValue() === 'รับบอลเท้าซ้ายดีขึ้น', 'the note was lost')
})

await step('on a small phone the tabs fit, and stay in reach far down a part', async () => {
  await coach.setViewportSize({ width: 320, height: 640 })
  await go(`${teamPath}?tab=notes`, coach)
  expect(await coach.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways')
  expect(await coach.locator('.tp-tabs a').evaluateAll(links => links.every(link => link.scrollWidth <= link.clientWidth && link.getBoundingClientRect().height >= 44)), 'a tab is cut off or too small')
  await coach.evaluate(() => window.scrollTo(0, 700))
  await tap(tab('แผนซ้อม'))
  const top = await heading('แผนซ้อมทีม').evaluate(title => title.getBoundingClientRect().top)
  expect(top > 60 && top < 320, `the part does not start at its top: ${top}`)
  await coach.setViewportSize({ width: 390, height: 844 })
})

await step('the coach deletes the team by typing its name', async () => {
  await tap(tab('จัดการ'))
  await coach.getByText('ลบทีม', { exact: true }).click()
  const confirm = coach.getByRole('button', { name: 'ลบทีมนี้ถาวร', exact: true })
  expect(await confirm.isDisabled(), 'delete was possible before the name was typed')
  await coach.locator('#tp-delete-name').fill(TEAM_NAME)
  await tap(confirm)
  await coach.waitForURL(url => new URL(url).pathname === '/team-members', { timeout: 15000 })
  expect(state.tables.teams.length === 0, `teams left: ${state.tables.teams.length}`)
  const left = ['team_members', 'team_join_links', 'team_join_requests', 'team_staff'].filter(table => state.tables[table].length)
  expect(left.length === 0, `rows of the team were left in ${left.join(', ')}`)
})

await h.finish()
