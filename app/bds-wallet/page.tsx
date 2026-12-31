import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { WalletCards, Sparkles } from 'lucide-react'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import GlassPage from '@/components/GlassPage'
import PageHeader from '@/components/PageHeader'
type Wallet={balance:number;total_earned:number;total_spent:number}; type Tx={id:string;amount:number;description:string;created_at:string;transaction_type:string}
export default async function BdsWalletPage() {
  const tl = await getTranslations('labels')
  const s = await createServerSupabaseClient()
  const { data: { user } } = await s.auth.getUser()
  if (!user) redirect('/login?next=/bds-wallet')
  const t = await getTranslations('header')
  const [{ data: wallet }, { data: txs }] = await Promise.all([
    s.from('bds_wallets').select('balance,total_earned,total_spent').eq('user_id', user.id).maybeSingle(),
    s.from('bds_transactions').select('id,amount,description,created_at,transaction_type').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
  ])
  const w = (wallet ?? { balance: 0, total_earned: 0, total_spent: 0 }) as Wallet
  const rows = (txs ?? []) as Tx[]
  return <GlassPage header={<PageHeader back={{ href: '/profile', label: t('back.profile') }} eyebrow="BDS WALLET" />} kicker={tl('walletPage.eyebrow')} title={<>{tl('walletPage.titleLine1')} {tl('walletPage.titleLine2')}</>} lead="เครดิตภายใน DOENSAI ไม่มีมูลค่าเงินและไม่สามารถโอนได้">
    <section className="gp-card gp-figure"><WalletCards size={28} aria-hidden="true" /><span>{tl('walletPage.balance')}</span><b>{w.balance} BDS</b></section>
    <section className="gp-figures">
      <div className="gp-card gp-figure"><small>ได้รับทั้งหมด</small><b>{w.total_earned} BDS</b></div>
      <div className="gp-card gp-figure"><small>ใช้ไปทั้งหมด</small><b>{w.total_spent} BDS</b></div>
    </section>
    <section className="gp-card">
      <h2 className="gp-title">รายการล่าสุด</h2>
      {rows.length === 0 ? <p className="gp-muted">{tl('walletPage.empty')}</p> : <ul className="gp-rows">{rows.map(row => <li key={row.id}>
        <div><b>{row.description}</b><small>{new Date(row.created_at).toLocaleDateString('th-TH')}</small></div>
        <b className={row.amount > 0 ? 'is-plus' : 'is-minus'}>{row.amount > 0 ? '+' : ''}{row.amount} BDS</b>
      </li>)}</ul>}
    </section>
    <p className="gp-meta"><Sparkles size={15} aria-hidden="true" /> {tl('walletPage.note')}</p>
  </GlassPage>
}
