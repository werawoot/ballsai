import { getTranslations } from 'next-intl/server'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import SponsorClient, { type BrandProfile, type Opportunity, type Interest } from './SponsorClient'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'

export default async function SponsorPage() {
  const tl = await getTranslations('labels')
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/sponsor')
  const { data: profile } = await supabase.from('sponsor_profiles').select('id, brand_name, description, website_url').eq('owner_id', user.id).maybeSingle()
  const { data: opportunities } = profile
    ? await supabase.from('sponsorship_opportunities').select('id,title,description,sport,province,age_note,benefit_note,deadline_at,status,created_at').eq('sponsor_id', profile.id).order('created_at', { ascending: false })
    : { data: [] }
  const ids = (opportunities ?? []).map(item => item.id)
  const { data: interests } = ids.length
    ? await supabase.from('sponsorship_interests').select('id,opportunity_id,message,status,created_at,athlete_profiles(display_name,province,position,verification_level)').in('opportunity_id', ids).order('created_at', { ascending: false })
    : { data: [] }
  return <GlassPage wide header={<PageHeader actions={<Link href="/sponsorships" className="bds-page-header-link"><span>ดูโอกาสสาธารณะ</span></Link>} />} kicker={tl('sponsorPage.eyebrow')} title={<>{tl('sponsorPage.titleLine1')} {tl('sponsorPage.titleLine2')}</>} lead="เปิดโอกาสให้นักกีฬาที่อนุญาตเผยแพร่โปรไฟล์เลือกแสดงความสนใจด้วยตัวเอง">
    <SponsorClient profile={profile as BrandProfile | null} opportunities={(opportunities ?? []) as Opportunity[]} interests={(interests ?? []) as unknown as Interest[]} />
  </GlassPage>
}
