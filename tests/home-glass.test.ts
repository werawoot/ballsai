import { type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The competition page, /compete (what the glass home page showed until the owner made the home
// page the training app, 9 Dec 2026; ADR-014): real rows only, numbers only once they mean
// something, no adverts (ADR-012), and the sports that are not built yet marked as coming.
const data = vi.hoisted(() => ({
  tournaments: [] as Record<string, unknown>[],
  ranks: [] as Record<string, unknown>[],
  counts: { tournaments: 0, openTournaments: 0, athletes: 0, results: 0 },
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl')
  const messages = (await import('@/messages/th.json')).default
  return {
    getLocale: async () => 'th',
    getTranslations: async (namespace: string) => createTranslator({ locale: 'th', messages, namespace: namespace as never }),
  }
})
vi.mock('@/components/PageHeader', () => ({ default: () => null }))
vi.mock('@/lib/sample-data', () => ({ sampleTournaments: [], samplePlayerRanks: [], isSampleId: () => false, showDemoData: false }))
vi.mock('@/lib/public-data', () => ({
  getPublicOpenTournaments: async () => data.tournaments,
  getPublicRankings: async () => data.ranks,
  getPublicPlatformCounts: async () => data.counts,
}))

import Compete from '@/app/compete/page'

const render = async () => renderToStaticMarkup(await (Compete as () => Promise<ReactElement>)())
const cup = (id: string, name: string, start: string) => ({ id, name, location: 'สนามกีฬากลาง ขอนแก่น', start_date: start, end_date: start, fee: 500, max_teams: 8, status: 'open' })

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-12T03:00:00Z')) })
afterEach(() => vi.useRealTimers())

describe('the competition page', () => {
  it('leads with the next open tournament that is not over, with its countdown and one way in', async () => {
    data.tournaments = [cup('old', 'รายการที่จบแล้ว', '2026-09-01'), cup('t1', 'ศึกเยาวชนขอนแก่น', '2026-10-24')]
    const html = await render()
    const card = html.slice(html.indexOf('id="hm-next-name"') - 400, html.indexOf('ดูรายละเอียดและสมัคร'))
    expect(card).toContain('ศึกเยาวชนขอนแก่น')
    expect(card).toContain('อีก 12 วัน')
    expect(html).not.toContain('รายการที่จบแล้ว')
    expect(html).toContain('href="/tournaments/t1"')
  })

  it('tells the three steps on sample cards when no tournament is open, each labelled a sample', async () => {
    data.tournaments = []
    const html = await render()
    expect(html).not.toContain('id="hm-next-name"')
    expect(html.match(/class="hm-fut-sample">การ์ดตัวอย่าง</g)).toHaveLength(3)
    expect(html).toContain('นักกีฬาตัวอย่าง')
    expect(html).toContain('href="/login"')
    // The starter card has no numbers it has not earned.
    const starter = html.slice(html.indexOf('hm-fut is-starter'), html.indexOf('hm-fut is-rated'))
    expect(starter).not.toMatch(/<b>[1-9][\d,]*<\/b>/)
  })

  it('shows the sample cards only when there is no next tournament to show', async () => {
    data.tournaments = [cup('t1', 'ศึกเยาวชนขอนแก่น', '2026-10-24')]
    expect(await render()).not.toContain('hm-fut-sample')
  })

  it('hides the platform numbers while they are small, and shows real ones once they are not', async () => {
    data.counts = { tournaments: 3, openTournaments: 1, athletes: 12, results: 2 }
    expect(await render()).not.toContain('ตัวเลขของระบบ')
    data.counts = { tournaments: 40, openTournaments: 6, athletes: 1200, results: 310 }
    const html = await render()
    expect(html).toContain('ตัวเลขของระบบ')
    expect(html).toContain('1,200')
  })

  it('carries no advert space and no made-up highlights', async () => {
    const html = await render()
    expect(html).not.toContain('โฆษณา</span>')
    expect(html).not.toMatch(/พื้นที่สำหรับโฆษณา|HIGHLIGHTS|02:18/)
  })

  it('marks every sport but football as coming soon, with no link', async () => {
    const html = await render()
    expect(html).toMatch(/<a[^>]*class="hm-sport is-on"[^>]*>[\s\S]*?<span>ฟุตบอล<\/span>[\s\S]*?<\/a>/)
    expect(html).toMatch(/<span class="hm-sport is-soon">[\s\S]*?<span>ฟุตซอล<\/span><small class="hm-soon">เร็ว ๆ นี้<\/small><\/span>/)
    expect(html).not.toMatch(/<a[^>]*>[^<]*ฟุตซอล/)
  })

  it('lists every other sport behind "กีฬาอื่น ๆ", all marked as coming and none linked', async () => {
    const html = await render()
    const panel = html.slice(html.indexOf('class="hm-more"'), html.indexOf('</details>'))
    expect(panel).toContain('กำลังจะมาทุกกีฬา')
    for (const sport of ['เซปักตะกร้อ', 'มวยไทย', 'กรีฑา', 'ว่ายน้ำ']) expect(panel).toContain(`<li>${sport}</li>`)
    expect(panel).not.toContain('<a ')
  })

  it('counts open tournaments on the football chip only once there are a few', async () => {
    data.counts = { tournaments: 3, openTournaments: 2, athletes: 0, results: 0 }
    expect(await render()).not.toContain('hm-sport-count')
    data.counts = { tournaments: 3, openTournaments: 7, athletes: 0, results: 0 }
    expect(await render()).toContain('· 7 รายการ')
  })

  it('says how the ranking is earned, and shows nothing invented when it is empty', async () => {
    data.ranks = []
    const html = await render()
    expect(html).toContain('คะแนนฝีมือจากผลแข่งที่ผู้จัดยืนยันเท่านั้น')
    expect(html).toContain('อันดับจะขึ้นเมื่อมีผลแข่งที่ผู้จัดยืนยันแล้ว')
  })
})

// The home page is the training app (owner, 9 Dec 2026).
describe('the home page', () => {
  const renderHome = async () => {
    const { default: Home } = await import('@/app/page')
    return renderToStaticMarkup(await (Home as () => Promise<ReactElement>)())
  }

  it('offers a first session with no sign-up as its one big action, and competition as a way out', async () => {
    const html = await renderHome()
    expect(html).toContain('แอปติดตามการฝึกฟุตบอล')
    expect(html).toMatch(/<a[^>]*href="\/training\/try"[^>]*class="gl-btn gl-btn-primary hn-cta"|<a[^>]*class="gl-btn gl-btn-primary hn-cta"[^>]*href="\/training\/try"/)
    expect(html).toContain('ไม่ต้องสมัคร')
    expect(html).toContain('href="/compete"')
    expect(html).not.toContain('รายการแข่งที่เปิดรับสมัคร')
  })

  it('names the AI coach as a coming add-on, not as something to use now', async () => {
    const html = await renderHome()
    expect(html).toContain('โค้ช AI ส่วนตัว')
    expect(html).toContain('แพ็กเกจเสริม · เร็ว ๆ นี้')
    expect(html).toContain('ยังไม่เปิดให้ใช้')
  })
})
