import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import EditProfileForm from '../EditProfileForm'
import { signAvatarUrls } from '@/lib/athlete-avatar'
import PageHeader from '@/components/PageHeader'
import { PUBLIC_PROFILE_COLUMNS, fetchMyAthletePrivate, fetchMyHeight } from '@/lib/athlete-private'
import { fetchConsentForm } from '@/lib/consent'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import '../../glass.css'
import '../profile.css'

// Editing the athlete profile, in sections: details, visibility, highlights,
// achievements. /profile shows the result. On the light glass design (ADR-014) like
// /profile: the title on its own photo, the form on frosted cards; the form, its wording and
// the guardian consent rule are unchanged.
export default async function EditProfilePage() {
  const cookieStore = await cookies()
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: cookiesToSet => cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
    },
  })
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/profile/edit')

  const t = await getTranslations('profileEdit')
  const [{ data: profile }, { data: athleteProfile }, { data: videos }, { data: achievements }, { data: highlights }, consents] = await Promise.all([
    supabase.from('profiles').select('full_name, province, team, position').eq('id', user.id).maybeSingle(),
    supabase.from('athlete_profiles').select(PUBLIC_PROFILE_COLUMNS).eq('user_id', user.id).maybeSingle(),
    supabase.from('athlete_videos').select('id, title, video_url, video_type').eq('athlete_id', user.id).order('created_at', { ascending: false }),
    supabase.from('athlete_achievements').select('id, title, event_name, achievement_year, proof_url, verification_status').eq('athlete_id', user.id).order('created_at', { ascending: false }),
    supabase.from('athlete_highlights').select('id, title, media_path, media_type, moderation_status').eq('athlete_id', user.id).order('created_at', { ascending: false }),
    fetchConsentForm(supabase, [user.id], await getLocale()),
  ])
  // An admin's hide of this profile, with its reason (sql/120); before sql/120 there is no table.
  const { data: hold } = await supabase.from('athlete_profile_holds').select('reason').eq('user_id', user.id).maybeSingle()
  // The birth date and consent time come only through my_athlete_private (sql/58), the height through my_athlete_height (sql/144).
  const storedAvatar = (athleteProfile as { profile_image_url?: string | null } | null)?.profile_image_url
  const [athletePrivate, height, avatarUrls] = await Promise.all([
    athleteProfile ? fetchMyAthletePrivate(supabase).catch(error => {
      console.error(JSON.stringify({ level: 'error', event: 'athlete_private_read_failed', code: error?.code ?? null }))
      return { birth_date: null, guardian_consent_at: null }
    }) : null,
    // Undefined when it cannot be read: the form then leaves it as it is.
    athleteProfile ? fetchMyHeight(supabase, user.id).catch((error: { code?: string }) => {
      console.error(JSON.stringify({ level: 'error', event: 'athlete_height_read_failed', code: error?.code ?? null }))
      return undefined
    }) : null,
    // The photo is a private object (T51): the form keeps the stored path, shows this URL.
    signAvatarUrls(supabase, [storedAvatar]),
  ])

  return (
    <main className="pf pf-editing gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.profileEdit)}>
      <PageHeader back={{ href: '/profile', label: t('back') }} />
      <section className="pf-edit-head"><h1 className="pf-edit-title">{t('title')}</h1></section>
      <div className="pf-edit">
        <EditProfileForm
          profile={profile}
          athleteProfile={athleteProfile ? { ...(athleteProfile as object), ...athletePrivate, height_cm: height } as never : null}
          videos={(videos ?? []) as never}
          achievements={(achievements ?? []) as never}
          highlights={(highlights ?? []) as never}
          userId={user.id}
          consents={consents}
          avatarUrl={storedAvatar ? avatarUrls.get(storedAvatar) ?? null : null}
          adminHold={hold ? { reason: (hold as { reason: string }).reason } : null}
        />
      </div>
    </main>
  )
}
