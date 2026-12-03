import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Trophy } from 'lucide-react'
import HallAwardForm from './HallAwardForm'
import { ACTIVE_SEASON, ACTIVE_SPORT } from '@/lib/season'

export default async function AdminHallPage() {
  const cookieStore = await cookies()
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => cookieStore.getAll(), setAll: items => items.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) } })
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const [{ data: profile }, { data: players }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('player_ranks').select('id, player_id, player_name, team, province, position').eq('sport', ACTIVE_SPORT).eq('season', ACTIVE_SEASON).order('pts', { ascending: false }).limit(500),
  ])
  if (profile?.role !== 'admin') redirect('/')
  return <main className="ag-page is-narrow"><div className="ag-topbar"><Link href="/admin"><ArrowLeft size={17} /> กลับ Admin</Link><Link href="/hall-of-fame"><Trophy size={17} /> ดู Hall of Fame</Link></div><section className="ag-hero"><div><p className="ag-eyebrow">OFFICIAL RECORDS</p><h1>HALL OF FAME<br /><em>ADMIN</em></h1></div></section><HallAwardForm players={(players ?? []) as never[]} /></main>
}
