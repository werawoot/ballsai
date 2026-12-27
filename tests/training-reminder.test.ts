import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import { TRAINING_PROGRAMS } from '@/lib/training/content'
import { fetchReminder, REMINDER_DEFAULT, REMINDER_TIMES, type Reminder } from '@/lib/training/reminder'
import TrainingReminder from '@/components/TrainingReminder'

const sql = readFileSync('sql/129-training-reminders-v1.sql', 'utf8')
const client = (answer: { data?: unknown; error?: { code: string } }) => ({ rpc: vi.fn(async () => ({ data: null, error: null, ...answer })) }) as never

describe('the rules the database and the app share (sql/129)', () => {
  it('offers half hours from 07:00 to 19:30, five in the afternoon first', () => {
    expect([REMINDER_TIMES[0], REMINDER_TIMES.at(-1), REMINDER_TIMES.length]).toEqual(['07:00', '19:30', 26])
    expect(REMINDER_TIMES).toContain(REMINDER_DEFAULT)
    expect(sql).toContain("send_at between '07:00' and '19:30'")
    expect(sql).toContain(`send_at time not null default '${REMINDER_DEFAULT}'`)
  })

  it('runs 8 weeks for every programme: a longer one needs a new SQL file', () => {
    expect(sql).toContain('<= 8 * cardinality(e.weekdays)')
    expect(new Set(TRAINING_PROGRAMS.map(program => program.weeks))).toEqual(new Set([8]))
  })

  it('closes every table and lets users call only their own three functions', () => {
    const granted = [...sql.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to ([\w, ]+);/g)].map(match => `${match[1]}: ${match[2]}`)
    expect(granted).toEqual(['my_training_reminder: authenticated', 'save_training_reminder: authenticated', 'stop_training_reminder: authenticated', 'push_public_key: anon, authenticated'])
    for (const [, table] of sql.matchAll(/create table if not exists public\.(\w+)/g)) expect(sql).toContain(`alter table public.${table} enable row level security`)
    expect(sql).not.toMatch(/create policy/)
  })
})

describe('reading it', () => {
  it('is nothing before SQL129, or when the read fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await fetchReminder(client({ error: { code: 'PGRST202' } }), 'a')).toBeNull()
    expect(log).not.toHaveBeenCalled()
    expect(await fetchReminder(client({ error: { code: '57014' } }), 'a')).toBeNull()
    expect(log).toHaveBeenCalledOnce()
    log.mockRestore()
  })

  it('on the server, and for a sender not ready, only what else stands there shows', () => {
    const show = (reminder: Reminder | null) => renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>, { locale: 'th', messages: th, timeZone: 'Asia/Bangkok' } as never,
      createElement(TrainingReminder, { userId: 'a', athleteId: 'a', offer: true, reminder }, 'install')))
    for (const reminder of [null, { role: 'self', key: null, at: null, paused: false }, { role: 'none', key: 'k', at: null, paused: false }, { role: 'self', key: 'k', at: '17:00', paused: false }] as const) expect(show(reminder)).toBe('install')
  })
})

describe('the phone, when a push comes (public/push-sw.js)', () => {
  const phone = (address: string) => {
    const on: Record<string, (event: unknown) => void> = {}, showNotification = vi.fn(), openWindow = vi.fn()
    runInNewContext(readFileSync('public/push-sw.js', 'utf8'), { URL, self: { location: { href: `https://doensai.com/push-sw.js?${address}` }, addEventListener: (name: string, run: (event: unknown) => void) => { on[name] = run }, registration: { showNotification }, clients: { openWindow } } })
    return { on, showNotification, openWindow }
  }
  it('shows the words it was given, names nobody, and opens the page', () => {
    const { on, showNotification, openWindow } = phone(String(new URLSearchParams({ title: th.reminder.push.title, body: th.reminder.push.self, lang: 'th', to: '/today' })))
    on.push({ waitUntil: () => {} })
    expect(showNotification).toHaveBeenCalledWith('วันนี้มีซ้อมนะ', expect.objectContaining({ body: 'แตะเพื่อดูแผนและเริ่มซ้อม', tag: 'training' }))
    on.notificationclick({ notification: { close: () => {} }, waitUntil: () => {} })
    expect(openWindow).toHaveBeenCalledWith('/today')
  })
  it('opens only our own pages, and keeps no page', () => {
    for (const to of ['https://evil.com', '//evil.com', '/\\evil.com', '']) {
      const { on, openWindow } = phone(String(new URLSearchParams({ to })))
      on.notificationclick({ notification: { close: () => {} }, waitUntil: () => {} })
      expect(openWindow).toHaveBeenCalledWith('/today')
      expect(Object.keys(on)).not.toContain('fetch')
    }
  })
})
