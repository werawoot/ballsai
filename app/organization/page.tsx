import { getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import OrganizationClient from './OrganizationClient'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
import Pagination from '@/components/Pagination'
import { parsePage } from '@/lib/pagination'
import { fetchMyOrganizationsPage } from '@/lib/organization-desk'
// Only organizations the user has accepted, filtered in the query (not left to RLS), one
// page at a time; member counts come from the database. See lib/organization-desk.ts.
export default async function OrganizationPage(props:{searchParams?: Promise<{page?:string}>}) {
  const tl = await getTranslations('labels')
  const searchParams = (await props.searchParams) ?? {}
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/organization')
  const page = parsePage(searchParams.page)
  const { organizations, hasNext } = await fetchMyOrganizationsPage(supabase, { userId: user.id, page })
  return <GlassPage header={<PageHeader />} kicker={tl('organizationPage.eyebrow')} title={<>{tl('organizationPage.titleLine1')} {tl('organizationPage.titleLine2')}</>} lead={tl('organizationPage.intro')}>
    <OrganizationClient organizations={organizations} />
    <Pagination basePath="/organization" page={page} hasNext={hasNext} />
  </GlassPage>
}
