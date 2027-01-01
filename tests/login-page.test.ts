import { describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ user: null as null | { id: string } }))
vi.mock('@/lib/supabase-server', () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: auth.user } }) } }) }))
const phone = vi.hoisted(() => ({ agent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36' }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'user-agent': phone.agent }) }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`) } }))
vi.mock('@/app/login/LoginPanel', () => ({ default: () => null }))
// The stats bar's counts come from the public cache; here it fails, and /login still opens.
const counts = vi.hoisted(() => ({ mode: 'fail' as 'fail' | 'hang' }))
vi.mock('@/lib/public-data', () => ({ getPublicPlatformCounts: () => counts.mode === 'hang' ? new Promise(() => {}) : Promise.reject(new Error('offline')) }))

import LoginPage from '@/app/login/page'

const open = (searchParams: Record<string, string>) => LoginPage({ searchParams: Promise.resolve(searchParams) } as never)

// Chrome test, 8 Oct 2026: a signed-in person who opened /login saw the sign-in form again.
describe('/login', () => {
  it('sends someone already signed in on to where they were going, or to their role\'s first page', async () => {
    auth.user = { id: 'u1' }
    await expect(open({})).rejects.toThrow('redirect /welcome')
    await expect(open({ next: '/card' })).rejects.toThrow('redirect /card')
    await expect(open({ next: '//evil.example' })).rejects.toThrow('redirect /welcome')
  })
  it('shows the form to someone signed out, and the admin form even when signed in', async () => {
    auth.user = null
    await expect(open({})).resolves.toBeTruthy()
    auth.user = { id: 'u1' }
    await expect(open({ admin: '1' })).resolves.toBeTruthy()
  })
})

// Review, 23 Oct 2026: the stats bar must never hold up signing in.
describe('/login stats bar', () => {
  it('opens with the facts and the provinces when the counts fail or hang', async () => {
    auth.user = null
    counts.mode = 'fail'
    const element = await open({}) as { props: { stats: { key: string }[] } }
    expect(element.props.stats.map((stat: { key: string }) => stat.key)).toEqual(['sports', 'roles', 'fee', 'provinces'])
    counts.mode = 'hang'
    const started = Date.now()
    const slow = await open({}) as { props: { stats: { key: string }[] } }
    expect(Date.now() - started).toBeLessThan(2000)
    expect(slow.props.stats.map((stat: { key: string }) => stat.key)).toEqual(['sports', 'roles', 'fee', 'provinces'])
  })
})

// Owner, 25 Dec 2026: testers are invited through LINE, and Google signs no one in inside it.
describe('/login opened inside another app', () => {
  const outside = async (params: Record<string, string>) => (await open(params) as unknown as { props: { outside: unknown } }).props.outside
  it('gives LINE a link that opens the same place in the phone\'s browser', async () => {
    auth.user = null
    counts.mode = 'fail'
    expect(await outside({ next: '/join/abc' })).toBeNull()
    phone.agent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0'
    expect(await outside({ next: '/join/abc' })).toEqual({ app: 'line', href: '/login?next=%2Fjoin%2Fabc&openExternalBrowser=1', tried: false })
  })
  it('knows when LINE was asked and stayed, and never passes an outside address on', async () => {
    expect(await outside({ next: '//evil.example', openExternalBrowser: '1' })).toEqual({ app: 'line', href: '/login?next=%2Fprofile&openExternalBrowser=1', tried: true })
  })
})
