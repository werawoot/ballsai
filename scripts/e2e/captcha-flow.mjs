// The not-a-bot box on the login page (Cloudflare Turnstile, T19) when it does not pass (owner, 27 Dec 2026: it said only
// "cannot connect to the website", over a grey button). What it says follows from Cloudflare's code, with
// another try where that can help. Cloudflare's script is stood in for (harness.mjs). Set-up as athlete-flow.mjs; docs/e2e.md.
import { createHarness, turnstile } from './harness.mjs'

const h = await createHarness()
const { step, expect, go, visible, audit, tap } = h
const OUT = process.env.E2E_OUT || '.e2e-out/'
const BOX = 'https://challenges.cloudflare.com/**'
const answers = (tab, then) => tab.route(BOX, route => route.fulfill({ contentType: 'text/javascript', body: turnstile(then) }))
const send = tab => tab.getByRole('button', { name: 'ส่งรหัสเข้าอีเมลของฉัน' })
const words = tab => tab.locator('.lg-trouble').innerText()

await step('a box that passes says nothing more, and the button waits only for the address', async () => {
  const tab = await h.guest()
  await go('/login', tab)
  await tab.getByPlaceholder('อีเมลของคุณ').fill('athlete@example.com')
  await tab.waitForFunction(() => !document.querySelector('.lg-panel .ui-btn-primary').disabled)
  expect(await tab.locator('.lg-trouble:not(:empty)').count() === 0, 'words over nothing')
})

await step('a site Cloudflare does not know: ours to put right, with Google as the way on', async () => {
  const tab = await h.guest()
  await answers(tab, 'options["error-callback"]("110200"); setTimeout(() => options["error-callback"]("110200"), 100)')
  await go('/login', tab)
  await visible('ช่องยืนยันมีปัญหาที่ฝั่งเว็บ', tab)
  const said = await words(tab)
  expect(said.includes('เข้าด้วย Google ด้านล่าง') && said.includes('110200'), said)
  expect(await tab.getByRole('button', { name: 'ลองใหม่' }).count() === 0, 'another try cannot help here')
  expect(await send(tab).isDisabled(), 'a code could be asked for without the box')
  await audit('/login (the box is not set up)', tab)
  await tab.screenshot({ path: `${OUT}site.png`, fullPage: true })
})

await step('a box that never loads: another try asks for it again, and then it passes', async () => {
  const tab = await h.guest()
  await tab.route(BOX, route => route.abort())
  await go('/login', tab)
  await visible('โหลดช่องยืนยันไม่ได้', tab)
  await tab.screenshot({ path: `${OUT}blocked.png`, fullPage: true })
  await tab.unroute(BOX)
  await tap(tab.getByRole('button', { name: 'ลองใหม่' }))
  await tab.waitForFunction(() => !document.querySelector('.lg-trouble:not(:empty)'))
  await tab.getByPlaceholder('อีเมลของคุณ').fill('athlete@example.com')
  await tab.waitForFunction(() => !document.querySelector('.lg-panel .ui-btn-primary').disabled)
})

await step('a box that takes too long says so, and goes on when it comes', async () => {
  const tab = await h.guest()
  let come = () => {}
  await tab.route(BOX, async route => { await new Promise(resolve => { come = resolve }); await route.fulfill({ contentType: 'text/javascript', body: turnstile('options.callback("e2e-token")') }) })
  h.expectLoad()
  await tab.goto(`${h.BASE}/login`, { waitUntil: 'domcontentloaded' })
  await tab.getByText('โหลดช่องยืนยันไม่ได้').waitFor({ timeout: 20000 })
  come()
  await tab.waitForFunction(() => !document.querySelector('.lg-trouble:not(:empty)'))
})

await step('a check that fails and then passes by itself takes its words away', async () => {
  const tab = await h.guest()
  await answers(tab, 'options["error-callback"]("300030"); setTimeout(() => options.callback("e2e-token"), 1500)')
  await go('/login', tab)
  await visible('ยืนยันไม่สำเร็จ', tab)
  await tab.waitForFunction(() => !document.querySelector('.lg-trouble:not(:empty)'))
})

await step('a browser the box cannot run in: another one, not another try', async () => {
  const tab = await h.guest()
  await answers(tab, 'options["unsupported-callback"]()')
  await go('/login', tab)
  await visible('เบราว์เซอร์นี้ใช้ช่องยืนยันไม่ได้', tab)
  const said = await words(tab)
  expect(!said.includes('ลองใหม่') && !said.includes('รหัสปัญหา'), said)
})

await step('inside LINE, where Google does not work, it is not offered', async () => {
  const line = await h.guest({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0' })
  await answers(line, 'options["error-callback"]("110200")')
  await go('/login', line)
  await visible('ช่องยืนยันมีปัญหาที่ฝั่งเว็บ', line)
  expect(!(await words(line)).includes('Google'), await words(line))
})

await h.finish()
