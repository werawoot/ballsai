import { readFileSync } from 'node:fs'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import th from '@/messages/th.json'
import { funnelDays, funnelSteps } from '@/lib/training/funnel'

const db = vi.hoisted(() => ({ result: { data: null, error: null } as { data: unknown; error: { code: string } | null }, rpc: vi.fn() }))
vi.mock('@/lib/supabase-server', () => ({ createServerSupabaseClient: async () => ({ rpc: async (...args: unknown[]) => { db.rpc(...args); return db.result } }) }))
vi.mock('next-intl/server', () => ({ getTranslations: async (namespace: string) => createTranslator({ locale: 'th', messages: th, namespace } as never) }))
import AdminTrainingPage from '@/app/admin/training/page'

const totals = { days: 30, signed_up: 20, athletes: 10, started: 4, trained: 2, trained_3: 1, returned: 0 }
const render = async (days?: string) => renderToStaticMarkup(createElement('div', null, await AdminTrainingPage({ searchParams: Promise.resolve({ days }) }) as ReactElement))

describe('/admin/training', () => {
  it('compares each step with the one before, and the last two with everyone who trained', () => {
    expect(funnelSteps(totals)?.map(step => step.percent)).toEqual([null, 50, 40, 50, 50, 0])
    expect(funnelSteps({ ...totals, trained: 0, trained_3: 0 })?.map(step => step.percent)).toEqual([null, 50, 40, 0, null, null])
    expect(funnelSteps({ signed_up: 1 })).toBeNull()
  })

  it('takes only the offered periods', () => {
    expect([undefined, '7', '90', '5000', 'x'].map(funnelDays)).toEqual([30, 7, 90, 30, 30])
  })

  it('shows the totals, and says what is wrong instead of showing zeros', async () => {
    db.result = { data: totals, error: null }
    expect(await render('7')).toContain(th.adminTraining.started)
    expect(db.rpc).toHaveBeenLastCalledWith('admin_training_funnel', { p_days: 7 })
    db.result = { data: null, error: { code: 'PGRST202' } }
    expect(await render()).toContain(th.adminTraining.notReady)
    db.result = { data: null, error: { code: '42501' } }
    const failed = await render()
    expect(failed).toContain(th.adminTraining.failed)
    expect(failed).not.toContain('<ol')
  })

  it('SQL126 is admin only, read-only, and callable by nobody signed out', () => {
    const sql = readFileSync('sql/126-training-funnel-v1.sql', 'utf8')
    expect(sql).toMatch(/not coalesce\(public\.is_admin\(\), false\)/)
    expect(sql).toMatch(/stable\s+security definer\s+set search_path = ''/)
    expect(sql).toMatch(/revoke all on function public\.admin_training_funnel\(integer\) from public, anon;/)
    expect(sql).not.toMatch(/create table|alter table|insert into|update public|delete from/i)
  })
})
