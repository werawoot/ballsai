import { createElement, type ComponentType, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { withFallback, type Locale } from '@/i18n/config'
import { isPrivatePath } from '@/lib/seo'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

// /progress, the athlete's Progress tab (ADR-015, owner 8 Nov 2026): only what was recorded.

const db = vi.hoisted(() => ({ invited: false, consented: false, age: null as number | null, locale: 'th' as 'th' | 'en', lists: {} as Record<string, unknown[]>, missing: false, user: 'me' as string | null, goal: null as string | null, failCheckinPage: -1, tables: [] as string[] }))
function fakeClient() {
  const from = (table: string) => {
    db.tables.push(table)
    const builder: Record<string, unknown> = {}
    for (const name of ['select', 'eq', 'order', 'gte', 'is', 'limit']) builder[name] = () => builder
    builder.maybeSingle = async () => ({ data: table === 'measurement_access' ? (db.invited ? { user_id: 'me' } : null)
      : table === 'measurement_consent' ? (db.consented ? { version: 'v2' } : null)
      : table === 'athlete_profiles' ? { user_id: 'me' } : table === 'athlete_training_goals' && db.goal ? { goal_key: db.goal } : null, error: null })
    builder.range = (start: number) => { (builder as { start?: number }).start = start; return builder }
    builder.then = (resolve: (value: unknown) => unknown) => {
      if (db.missing) return Promise.resolve({ data: null, error: { code: 'PGRST205' } }).then(resolve)
      const start = (builder as { start?: number }).start ?? 0
      if (table === 'training_checkins' && start === db.failCheckinPage) return Promise.resolve({ data: null, error: { code: 'XX000' } }).then(resolve)
      return Promise.resolve({ data: (db.lists[table] ?? []).slice(start, start + 1000), error: null }).then(resolve)
    }
    return builder
  }
  return { from, rpc: async () => ({ data: db.age, error: null }), auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) } }
}
vi.mock('@supabase/ssr', () => ({ createServerClient: () => fakeClient() }))
vi.mock('next/headers', () => ({ cookies: () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`) }, useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/progress' }))
const messagesFor = (locale: Locale) => locale === 'th' ? th : withFallback(en, th)
vi.mock('next-intl/server', () => ({
  getLocale: async () => db.locale,
  getTranslations: async (namespace?: string) => createTranslator({ locale: db.locale, messages: messagesFor(db.locale), namespace } as never),
}))

import ProgressPage from '@/app/progress/page'

const render = async (locale: Locale = 'th') => {
  db.locale = locale
  const page = await (ProgressPage as () => Promise<ReactElement>)()
  return renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>, { locale, messages: messagesFor(locale), timeZone: 'Asia/Bangkok' } as never, page))
}
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)

describe('/progress', () => {
  it('asks a signed-out visitor to sign in, and is never indexed', async () => {
    db.user = null
    await expect(render()).rejects.toThrow('redirect /login?next=/progress')
    db.user = 'me'
    expect(isPrivatePath('/progress')).toBe(true)
  })

  it('shows recorded sessions, minutes and effort points, labelled as self-recorded', async () => {
    db.missing = false
    db.lists = {
      training_enrollments: [{ id: 'a', program_id: 'u14-prevention-01', weekdays: [0, 2, 4], start_date: today, status: 'active' }],
      training_checkins: [{ enrollment_id: 'a', session_date: today }],
    }
    const page = text(await render())
    expect(page).toContain('1 ครั้ง')
    expect(page).toContain('20 นาที')
    expect(page).toContain('50 แต้มขยัน')
    expect(page).toContain(th.progressPage.selfNote)
    // The training level from effort points (ADR-015), with how far the next one is.
    expect(page).toContain('ระดับฝึกซ้อม 1')
    expect(page).toContain('อีก 9 ครั้งถึงระดับ 2')
  })

  it('reads every check-in, past the 1,000-row page', async () => {
    const days = Array.from({ length: 1200 }, (_, index) => ({ enrollment_id: 'a', session_date: new Date(Date.UTC(2020, 0, 1 + index)).toISOString().slice(0, 10) }))
    db.lists = { training_enrollments: [{ id: 'a', program_id: 'u14-prevention-01', weekdays: [0, 2, 4], start_date: '2020-01-01', status: 'completed' }], training_checkins: days }
    expect(text(await render())).toContain('1,200 ครั้ง')
  })

  it('shows no totals when a page of the history fails, rather than short ones', async () => {
    const days = Array.from({ length: 1200 }, (_, index) => ({ enrollment_id: 'a', session_date: new Date(Date.UTC(2020, 0, 1 + index)).toISOString().slice(0, 10) }))
    db.lists = { training_enrollments: [{ id: 'a', program_id: 'u14-prevention-01', weekdays: [0, 2, 4], start_date: '2020-01-01', status: 'completed' }], training_checkins: days }
    db.failCheckinPage = 1000
    const page = text(await render())
    expect(page).toContain('อ่านประวัติการซ้อมได้ไม่ครบ')
    expect(page).not.toContain('1,000 ครั้ง')
    db.failCheckinPage = -1
  })

  it('invites a new athlete to pick a programme, with no chart of nothing', async () => {
    db.lists = {}
    const html = await render()
    expect(text(html)).toContain('เลือกโปรแกรมฝึก')
    expect(html).toContain('href="/training"')
    expect(html).not.toContain('pg-weeks')
  })

  it('shows the current goal with a way to change it, or a way to set one (ADR-015)', async () => {
    db.lists = { training_enrollments: [{ id: 'a', program_id: 'u14-prevention-01', weekdays: [0, 2, 4], start_date: today, status: 'active' }], training_checkins: [] }
    db.goal = 'speed'
    let html = await render()
    expect(text(html)).toContain('เป้าหมาย: เร็วและคล่องตัวขึ้น')
    expect(html).toContain('href="/training?tab=programs&amp;goal=change"')
    db.goal = null
    html = await render()
    expect(text(html)).toContain('ตั้งเป้าหมาย')
  })

  it('says when training is not switched on yet', async () => {
    db.missing = true
    expect(text(await render())).toContain('SQL63')
    db.missing = false
  })

  it('speaks English without Thai', async () => {
    db.lists = { training_enrollments: [{ id: 'a', program_id: 'u14-prevention-01', weekdays: [0, 2, 4], start_date: today, status: 'active' }], training_checkins: [{ enrollment_id: 'a', session_date: today }] }
    const html = await render('en')
    // The header's language switch says ไทย on purpose; the page body is checked.
    expect(text(html.slice(html.indexOf('pg-title')))).not.toMatch(/[ก-ฺเ-๛]/)
  })

  it('shows the latest self-test results on the progress card only while the tests are switched on', async () => {
    db.missing = false
    db.lists = { training_enrollments: [], training_checkins: [], athlete_self_tests: [{ test_key: 'juggling', value: 20, test_date: '2026-11-01' }] }
    expect(text(await render())).not.toContain('ผลล่าสุด')
    process.env.NEXT_PUBLIC_SELF_TESTS = 'true'
    try {
      const page = text(await render())
      expect(page).toContain('ผลล่าสุด')
      expect(page).toContain('ครั้งล่าสุด 20 ครั้ง')
      expect(page).toContain('ฉันกรอกเอง')
    } finally { delete process.env.NEXT_PUBLIC_SELF_TESTS }
  })
})

it('requires a verified adult and explicit opt-in before journal fields appear', async () => {
  db.missing = false
  db.lists = { training_enrollments: [], training_checkins: [] }
  try {
    db.age = 20
    vi.stubEnv('PRIVATE_MEASUREMENTS', 'false')
    expect(await render()).not.toContain(th.journal.title)
    vi.stubEnv('PRIVATE_MEASUREMENTS', 'true')
    expect(await render()).not.toContain(th.journal.title)
    db.invited = true
    for (const age of [null, 14, 17, 18, 19]) {
      db.age = age
      expect(await render()).not.toContain(th.journal.title)
    }
    db.age = 20
    const html = await render()
    expect(html).toContain(th.journal.adultConfirm)
    expect(html).toContain(th.journal.consent)
    expect(html.match(/type="checkbox" required=""/g)).toHaveLength(2)
    expect(html).not.toContain('name="weight_kg"')
    expect(html).toContain('href="/privacy"')
    expect(html).toContain(th.journal.retention)
    expect(html).not.toContain(th.dataRights.exportJournal)
    db.consented = true
    db.invited = false
    const paused = await render()
    expect(paused).toContain(th.journal.withdraw)
    expect(paused).toContain(th.dataRights.exportJournal)
    expect(paused).not.toContain(th.journal.open)
    vi.stubEnv('PRIVATE_MEASUREMENTS', 'false')
    expect(await render()).toContain(th.journal.withdraw)
  } finally {
    db.consented = false
    db.invited = false
    vi.unstubAllEnvs()
    db.age = null
  }
})

// ADR-016: no weight features for children. A child, or an account with no birth date, sees no
// word about the journal and the page never reads its tables; while the journal is switched
// off nobody is told about it.
it('says nothing about the journal to a child or while it is switched off', async () => {
  db.missing = false
  db.lists = { training_enrollments: [], training_checkins: [] }
  try {
    vi.stubEnv('PRIVATE_MEASUREMENTS', 'true')
    for (const age of [null, 9, 14, 19]) {
      db.age = age
      db.tables = []
      const html = await render()
      expect(html).not.toContain(th.dataRights.unavailable)
      expect(html).not.toContain(th.journal.title)
      expect(db.tables).not.toContain('measurement_consent')
      expect(db.tables).not.toContain('measurement_access')
    }
    db.age = 20
    expect(await render()).toContain(th.dataRights.unavailable)
    vi.stubEnv('PRIVATE_MEASUREMENTS', 'false')
    expect(await render()).not.toContain(th.dataRights.unavailable)
  } finally {
    vi.unstubAllEnvs()
    db.age = null
  }
})
