import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))

import SessionRunner from '@/app/training/[programId]/session/SessionRunner'

// The guided session (owner, 12 Dec 2026: "เริ่มจอฝึกสด") opens on its plan and one start button.
// The pain question that used to come first (mockup v5-B, docs/training-flow-v1.md rule 2) was
// removed by the owner on 11 Dec 2026 (ADR-017 decision 13): nothing to answer before training.
const render = (messages: typeof th, locale: string) => renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>,
  { locale, messages, timeZone: 'Asia/Bangkok' } as never,
  createElement(SessionRunner as ComponentType<never>, {
    programId: 'u10-foundation-01', enrollmentId: 'e1', userId: 'me', today: '2026-10-06', plannedToday: true, alreadyDone: false,
    drills: [{ id: 'a1-react-jog', name: 'Jog', dose: '2 min', doseEn: '2 min', how: 'Jog', seconds: 120, image: '/training/drills/a1-react-jog.webp', motion: '/training/drills/a1-react-jog.mp4' }, { id: 'a2-skip', name: 'Skip', dose: '2 × 30 s', doseEn: '2 × 30 s', how: 'Skip', seconds: 30, image: '/training/drills/a2-skip.webp', motion: '/training/drills/a2-skip.mp4' }],
    heading: { code: 'X', title: 'Warm-up', week: 'Week 1' }, after: { done: 0, total: 16, streak: 0, next: null },
  } as never)))
describe('a session starts without a pain question', () => {
  it('opens on the plan and one start button, with no gate and no pain answer to give', () => {
    const html = render(th, 'th')
    expect(html).not.toContain('role="dialog"')
    expect(html).not.toContain('tr-gate')
    expect(html).not.toContain('เจ็บไหม')
    expect(html.match(/<button[^>]*gl-btn-primary[^>]*>เริ่มฝึก<\/button>/g)).toHaveLength(1)
    // 2 min + 2 × 30 s: three timed steps, 3 minutes.
    expect(html).toContain('2 ท่า · จับเวลารวม 3 นาที')
    expect(html).toContain('Jog')
    expect(html).toContain('href="/training/drills/a2-skip"')
  })

  it('is the same in English', () => {
    const html = render(en as typeof th, 'en')
    expect(html).not.toContain('role="dialog"')
    expect(html).not.toMatch(/pain/i)
  })
})
