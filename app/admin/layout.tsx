import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { glassSceneStyle } from '@/lib/stock-photos'
import AdminNavigation from './_components/AdminNavigation'
import './admin.css'
import '../glass.css'
import './admin-glass.css'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin') redirect('/')
  // The admin area on the light glass design (ADR-014; owner, 3 Dec 2026): the blurred grass behind
  // every admin page, no head photo.
  return <div className="admin-shell gl gl-scene" style={glassSceneStyle(null)}><AdminNavigation /><div className="admin-content">{children}</div></div>
}
