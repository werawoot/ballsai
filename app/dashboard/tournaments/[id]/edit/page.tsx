import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import EditTournamentForm from './EditTournamentForm'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import { getTranslations } from 'next-intl/server'

type TournamentRecord = {
  id: string
  name: string
  description: string | null
  location: string
  start_date: string
  end_date: string | null
  fee: number
  promptpay: string | null
  max_teams: number | null
  status: string
  organizer_id: string
}

export default async function EditTournamentPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const tl = await getTranslations('labels')
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options))
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  const isOrganizer = profile?.role === 'organizer' || profile?.role === 'admin'

  const { data: tournament } = await supabase
    .from('tournaments')
    .select('*')
    .eq('id', params.id)
    .single()

  const typedTournament = (tournament ?? null) as TournamentRecord | null
  if (!typedTournament) redirect('/dashboard')

  if (profile?.role !== 'admin' && typedTournament.organizer_id !== user.id) {
    redirect('/dashboard')
  }
  // An applicant edits their own draft while the request waits (ADR-013).
  if (!isOrganizer && typedTournament.status !== 'draft') redirect('/organizer-request')

  return (
    <GlassPage header={<PageHeader back={{ href: '/dashboard', label: tl('dashboardLabels.back') }} />} title="แก้ไขรายการแข่ง" lead={typedTournament.name}>
      <EditTournamentForm tournament={typedTournament} canOpen={isOrganizer} />
    </GlassPage>
  )
}
