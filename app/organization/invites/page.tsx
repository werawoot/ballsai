import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import InviteClient from './InviteClient'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
type Invite={id:string;role:string;invited_at:string;organizations:{name:string;kind:string;province:string}|null}
export default async function Invites() {
  const s = await createServerSupabaseClient()
  const { data: { user } } = await s.auth.getUser()
  if (!user) redirect('/login?next=/organization/invites')
  const t = await getTranslations('header')
  const { data } = await s.from('organization_members').select('id,role,invited_at,organizations(name,kind,province)').eq('user_id', user.id).eq('status', 'pending').order('invited_at', { ascending: false })
  return <GlassPage header={<PageHeader back={{ href: '/organization', label: t('back.myOrganization') }} />} title="คำเชิญองค์กร">
    <InviteClient invites={(data ?? []) as unknown as Invite[]} />
  </GlassPage>
}
