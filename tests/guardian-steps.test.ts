import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { guardianStepsApply } from '@/lib/guardian-steps'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }))

import GuardianLinksClient from '@/app/guardian/GuardianLinksClient'

// A parent cannot link a child who has no account yet: request_guardian_link (sql/21) needs
// the athlete's account and an athlete profile (ATHLETE_PROFILE_REQUIRED). So a parent with
// no linked child is told the order before the form: the child signs up first, the parent asks
// for the link with the child's login email, the child accepts. The consent wording is not
// touched (UX request ข).
const STEPS = ['น้องสมัครบัญชีและทำโปรไฟล์ก่อน', 'ผู้ปกครองใส่อีเมลที่น้องใช้ล็อกอินเพื่อขอเชื่อม', 'น้องกดยอมรับในบัญชีของน้อง']
const render = (props: Record<string, unknown>, messages = th as typeof th, locale = 'th') => renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>,
  { locale, messages, timeZone: 'Asia/Bangkok' } as never, createElement(GuardianLinksClient as ComponentType<never>, props as never)))
const link = (status: string, more: Record<string, unknown> = {}) => ({ id: `l-${status}`, athleteId: 'kid', status, requested_at: '2026-10-01', athlete: { display_name: 'น้องตัวอย่าง', is_public: false }, ...more })

describe('where the three steps apply', () => {
  it('only to a guardian who is choosing to follow an athlete', () => {
    expect(guardianStepsApply('guardian', 'follow_athlete')).toBe(true)
    expect(guardianStepsApply('guardian', 'find_competitions')).toBe(false)
    expect(guardianStepsApply('athlete', 'follow_athlete')).toBe(false)
    expect(guardianStepsApply(null, 'follow_athlete')).toBe(false)
  })
})

describe('/guardian for a parent with no linked child', () => {
  it('lists the three steps, in order, before the form', () => {
    const html = render({ isGuardian: true, links: [], incoming: [] })
    const at = STEPS.map(step => html.indexOf(step))
    expect(at.every(index => index > -1)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(Math.max(...at)).toBeLessThan(html.indexOf('type="email"'))
  })

  it('also when earlier requests were declined or revoked', () => {
    expect(render({ isGuardian: true, links: [link('declined'), link('revoked')], incoming: [] })).toContain(STEPS[0])
  })

  it('not once a child is linked or a request is waiting for the child', () => {
    expect(render({ isGuardian: true, links: [link('accepted')], incoming: [] })).not.toContain(STEPS[0])
    expect(render({ isGuardian: true, links: [link('pending')], incoming: [] })).not.toContain(STEPS[0])
  })

  it('not for someone who is not a guardian (there is no form to explain)', () => {
    expect(render({ isGuardian: false, links: [], incoming: [] })).not.toContain(STEPS[0])
  })

  it('leaves the consent wording and its checkbox where they were', () => {
    const html = render({ isGuardian: true, links: [], incoming: [] })
    expect(html).toContain('ผู้ปกครองต้องยืนยันความยินยอมก่อนส่งคำขอ')
    expect(html).toContain('ฉันเป็นผู้ปกครองหรือผู้มีอำนาจดูแล')
    expect(html.indexOf('type="email"')).toBeLessThan(html.indexOf('type="checkbox"'))
  })

  it('says the same in English', () => {
    const html = render({ isGuardian: true, links: [], incoming: [] }, en as typeof th, 'en')
    expect(html).toContain('Your child signs up and sets up their profile first')
    expect(html).toContain('Your child accepts in their own account')
  })
})

// UX report 8, mockup 5: the button is the primary colour and says what happens next. The
// words of the consent and its checkbox stay exactly where and what they were (checked above).
describe('/guardian: the request button', () => {
  const html = render({ isGuardian: true, links: [], incoming: [] })
  it('is the primary button of the glass theme (ADR-014)', () => {
    expect(html).toMatch(/<button[^>]*class="ui-btn ui-btn-primary"[^>]*>ส่งคำขอเชื่อมบัญชี<\/button>/)
  })
  it('says what happens next, right under it', () => {
    const button = html.indexOf('ส่งคำขอเชื่อมบัญชี</button>')
    expect(html.indexOf('ต่อไป: รอลูกกดยอมรับในบัญชีของลูก')).toBeGreaterThan(button)
  })
  it('says it in English too', () => {
    expect(render({ isGuardian: true, links: [], incoming: [] }, en as typeof th, 'en')).toContain('Next: wait for your child to accept')
  })
})

// Owner, 1 Jan 2027, the easiest-first rule: a parent who has a child here came to see the child, not to link one.
describe('/guardian for a parent who has a child here', () => {
  const html = render({ isGuardian: true, links: [link('pending', { id: 'p', athlete: null }), link('accepted', { week: 3 })], incoming: [] })
  it('opens on the child, with their progress as the one main button, and folds the form', () => {
    const form = html.slice(html.indexOf('<details'))
    expect(html.indexOf('น้องตัวอย่าง')).toBeLessThan(html.indexOf('<details'))
    expect(html.slice(0, html.indexOf('<details')).match(/ui-btn-primary/g)).toHaveLength(1)
    expect(html).toMatch(/<a[^>]*class="ui-btn ui-btn-primary"[^>]*href="\/guardian\/kid\/progress"/)
    expect(form).toContain('type="email"')
    expect(form).toContain(th.guardianPage.linkAnother)
    expect(html).not.toMatch(/<details[^>]*open/)
  })
  it('names the child and the fold as headings', () => {
    expect(html).toMatch(/<h2[^>]*>น้องตัวอย่าง<\/h2>/)
    expect(html).toMatch(new RegExp(`<summary><h2[^>]*>.*${th.guardianPage.linkAnother}</h2></summary>`))
  })
  it('puts a linked child before one who has not answered', () => {
    expect(html.indexOf('น้องตัวอย่าง')).toBeLessThan(html.indexOf(th.guardianPage.childFallback))
  })
  it('says how often the child trained in the last seven days, and that the child recorded it', () => {
    expect(html).toContain('7 วันนี้ซ้อม 3 ครั้ง')
    expect(html).toContain(th.guardianPage.weekSource)
    expect(render({ isGuardian: true, links: [link('accepted', { week: 0 })], incoming: [] })).toContain(th.guardianPage.weekNone)
    expect(render({ isGuardian: true, links: [link('accepted', { week: null })], incoming: [] })).not.toContain(th.guardianPage.weekSource)
  })
  it('shows no level or points that are not in the records (AGENTS.md rule 8)', () => {
    expect(html).not.toContain(th.guardianPage.level)
    const played = render({ isGuardian: true, links: [link('accepted', { athlete: { display_name: 'น้อง', is_public: false, progress: { xp_total: 120, current_level: 2 } } })], incoming: [] })
    expect(played).toContain(th.guardianPage.level)
  })
  it('tells a waiting parent what the child does next, with a link to send them', () => {
    const waiting = render({ isGuardian: true, links: [link('pending')], incoming: [] })
    expect(waiting).toContain(th.guardianPage.pendingNext)
    // Two that wait look the same until the child accepts, so each says when it was sent (Thai time).
    expect(render({ isGuardian: true, links: [link('pending', { requested_at: '2026-10-01T20:05:00Z' })], incoming: [] })).toMatch(/ส่งเมื่อ 2 ต\.ค\.\D*03:05/)
    expect(render({ isGuardian: true, links: [link('pending', { requested_at: '' })], incoming: [] })).not.toContain('ส่งเมื่อ')
    // A request sent to the wrong person is taken back here; the link of a child who accepted is ended in its own words.
    expect(waiting).toContain(`>${th.guardianPage.cancelRequest}</button>`)
    expect(waiting).not.toContain(th.guardianPage.revoke)
    for (const status of ['accepted', 'declined', 'revoked']) expect(render({ isGuardian: true, links: [link(status)], incoming: [] })).not.toContain(th.guardianPage.cancelRequest)
    // The child answers a request; it is not theirs to take back.
    expect(render({ isGuardian: false, links: [], incoming: [link('pending')] })).not.toContain(th.guardianPage.cancelRequest)
    const text = decodeURIComponent(waiting.match(/line\.me\/R\/share\?text=([^"]+)/)![1])
    expect(text).toMatch(/\/guardian\?openExternalBrowser=1$/)
  })
  it('keeps the form open, and an earlier answer under it, when no child is linked or waiting', () => {
    const declined = render({ isGuardian: true, links: [link('declined')], incoming: [] })
    expect(declined).not.toContain('<details')
    expect(declined.indexOf('type="email"')).toBeLessThan(declined.indexOf('ปฏิเสธแล้ว'))
  })
  it('shows what the page puts between the children and the form', () => {
    const between = render({ isGuardian: true, links: [link('accepted')], incoming: [], children: 'ข่าวจากทีม' })
    expect(between.indexOf('น้องตัวอย่าง')).toBeLessThan(between.indexOf('ข่าวจากทีม'))
    expect(between.indexOf('ข่าวจากทีม')).toBeLessThan(between.indexOf('<details'))
  })
})
