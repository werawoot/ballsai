import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import AdultsOnly from '@/components/AdultsOnly'
import { fetchMyHeight } from '@/lib/athlete-private'
import { healthGate } from '@/lib/health-age'
import { gateRefusal } from '@/lib/training/age-gate'
import { fetchStartGate } from '@/lib/training/age-gate-data'

// Phase 1 (owner, 2 Jan 2027; sql/144): under 20, or with no birth date, the app asks for no health record: how hard a session
// felt, the height, self-tests and runs. Who the database refuses is tried on Postgres (sql/checks/144-sandbox-test.mjs).
const render = (gate: 'young' | 'birthDate', locale: 'th' | 'en' = 'th') => renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>,
  { locale, messages: locale === 'th' ? th : en, timeZone: 'Asia/Bangkok' } as never, createElement(AdultsOnly, { gate })))

describe('who may keep a health record', () => {
  it('is someone known to be 20 or over', () => {
    expect([20, 41, 19, 11, null].map(healthGate)).toEqual(['open', 'open', 'young', 'young', 'birthDate'])
  })

  it('tells a closed page in plain words, with one way on', () => {
    const young = render('young'), born = render('birthDate')
    expect(young).toContain('เปิดให้อายุ 20 ปีขึ้นไปก่อน')
    expect(young.match(/<a /g)).toHaveLength(1)
    expect(young).toContain('href="/today"')
    expect(born).toContain('href="/profile/edit"')
    expect(born.match(/<a /g)).toHaveLength(1)
    expect(render('young', 'en')).toContain('20 and over')
  })

  it('reads the refusal of the database', () => {
    expect(gateRefusal({ message: 'HEALTH_RECORD_ADULTS_ONLY' })).toBe('adults')
    expect(gateRefusal({ message: 'TRAINING_BIRTH_DATE_REQUIRED' })).toBe('birthDate')
  })

  it('says at the start of a session whether the athlete is 20', async () => {
    const client = (birth_date: string | null) => ({
      rpc: async () => ({ data: [{ birth_date, guardian_consent_at: null }], error: null }),
      from: () => ({ select: () => ({ eq: () => ({ in: async () => ({ data: [], error: null }) }) }) }),
    }) as never
    expect((await fetchStartGate(client('1990-01-01'), 'me')).adult).toBe(true)
    expect((await fetchStartGate(client('2012-01-01'), 'me')).adult).toBe(false)
    expect((await fetchStartGate(client(null), 'me')).adult).toBe(false)
    const session = readFileSync('app/training/[programId]/session/page.tsx', 'utf8')
    // Without a version of the consents, the age decides; with one, the consent does (sql/138).
    expect(session).toContain('askEffort={consent ? consent.health : start.adult}')
  })
})

describe('the height', () => {
  const client = (answer: { data?: unknown; error?: { code: string } | null }, own?: unknown) => {
    const read = vi.fn(() => ({ eq: () => ({ maybeSingle: async () => ({ data: own, error: null }) }) }))
    return { read, client: { rpc: vi.fn(async () => ({ data: null, error: null, ...answer })), from: () => ({ select: read }) } as never }
  }

  it('is read by its owner only, through my_athlete_height', async () => {
    const after = client({ data: 171 })
    expect(await fetchMyHeight(after.client, 'me')).toBe(171)
    expect(after.read).not.toHaveBeenCalled()
  })

  it('is read from the owner\'s row until SQL144 is there, and a failed read is not "no height"', async () => {
    expect(await fetchMyHeight(client({ error: { code: 'PGRST202' } }, { height_cm: 168 }).client, 'me')).toBe(168)
    await expect(fetchMyHeight(client({ error: { code: '57014' } }).client, 'me')).rejects.toMatchObject({ code: '57014' })
  })

  it('is on no public page', () => {
    expect(readFileSync('app/players/[id]/page.tsx', 'utf8')).not.toMatch(/height/i)
    expect(readFileSync('lib/public-player.ts', 'utf8')).not.toMatch(/height/i)
  })
})

describe('before a session', () => {
  it('the ready screen and the free try both say the three warnings, with nothing more to press', () => {
    for (const words of [th, en]) expect(words.training.session.careText.length).toBeGreaterThan(40)
    expect(th.training.session.careText).toMatch(/ผู้ใหญ่.*เจ็บ.*ไม่ใช่คำแนะนำทางการแพทย์/)
    for (const file of ['app/training/[programId]/session/SessionRunner.tsx', 'app/training/try/TryFlow.tsx']) expect(readFileSync(file, 'utf8')).toContain("t('session.careText')")
  })
})

describe('sql/144', () => {
  const code = readFileSync('sql/144-young-health-records-v1.sql', 'utf8').replace(/--[^\n]*/g, '')

  it('uses the same age as the page', () => {
    expect(code).toContain("interval '20 years'")
    expect(readFileSync('lib/health-age.ts', 'utf8')).toContain('HEALTH_AGE = 20')
  })

  it('closes every new function to visitors', () => {
    const made = [...code.matchAll(/create or replace function public\.(\w+)\(/g)].map(match => match[1])
    const revoked = [...code.matchAll(/revoke all on function ([^;]+) from public, anon/g)].map(match => match[1]).join()
    expect(made).toHaveLength(8)
    for (const name of made) expect(revoked).toContain(`public.${name}(`)
  })
})
