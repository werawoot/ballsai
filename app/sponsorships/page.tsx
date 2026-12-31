import { getTranslations } from 'next-intl/server'
import Link from 'next/link'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import SponsorshipsClient, { type PublicOpportunity } from './SponsorshipsClient'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'

export default async function SponsorshipsPage() {
  const tl = await getTranslations('labels')
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: opportunities } = await supabase.from('sponsorship_opportunities').select('id,title,description,sport,province,age_note,benefit_note,deadline_at,created_at,sponsor_profiles(brand_name)').eq('status', 'open').order('created_at', { ascending: false }).limit(80)
  const { data: interests } = user ? await supabase.from('sponsorship_interests').select('opportunity_id').eq('athlete_id', user.id) : { data: [] }
  return <GlassPage wide header={<PageHeader actions={<Link href="/sponsor" className="bds-page-header-link"><span>{tl('sponsorshipsPage.forSponsors')}</span></Link>} />} kicker={tl('sponsorshipsPage.eyebrow')} title={<>{tl('sponsorshipsPage.titleLine1')} {tl('sponsorshipsPage.titleLine2')}</>} lead="เลือกแสดงความสนใจด้วยตัวเอง แบรนด์จะเห็นเฉพาะสิ่งที่คุณเปิดเผยในโปรไฟล์สาธารณะ">
    <SponsorshipsClient opportunities={(opportunities ?? []) as unknown as PublicOpportunity[]} appliedIds={(interests ?? []).map(row => row.opportunity_id)} signedIn={Boolean(user)} />
  </GlassPage>
}
