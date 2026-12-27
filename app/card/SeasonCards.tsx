import Image from 'next/image'
import { useLocale, useTranslations } from 'next-intl'

/** Verified matches in a season that earn the printed card (owner, 26 Dec 2026). */
export const SEASON_CARD_MATCHES = 5

// The printed card of a season (owner, 26 Dec 2026: "การ์ดจริงเหมือนพรีเมียร์ลีก"), told before it exists: no button,
// no price and nothing to sign up for. The picture is a sample and says so (AGENTS.md rule 8): one licensed photo
// model over three invented seasons (scripts/season-cards, docs/photo-credits.md).
export default function SeasonCards() {
  const t = useTranslations('card.printed')
  const locale = useLocale()
  return <section className="sc" aria-labelledby="sc-title">
    <div className="sc-picture">
      <Image alt={t('alt')} height={700} loading="lazy" src={`/photos/season-cards-${locale === 'en' ? 'en' : 'th'}.webp`} unoptimized width={1120} />
      <span className="sc-soon">{t('soon')}</span><span className="sc-sample">{t('sample')}</span>
    </div>
    <div className="sc-words">
      <h2 id="sc-title">{t('title')}</h2>
      <p>{t('lead')}</p>
      <ul><li>{t('earn', { count: SEASON_CARD_MATCHES })}</li><li>{t('buy')}</li></ul>
      <p className="sc-fair">{t('fair')}</p>
    </div>
  </section>
}
