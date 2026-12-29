import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { ArrowRight, Bandage, ExternalLink, Lock, Trash2, UsersRound } from 'lucide-react'
import PageHeader from '@/components/PageHeader'
import PreloadPhoto from '@/components/PreloadPhoto'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import { CONTENT_REVIEW, drillImage, namedLicence, TRAINING_PROGRAMS, TRAINING_SOURCES } from '@/lib/training/content'
import '../glass.css'
import './about-glass.css'

// Where the training comes from, whose knowledge it is and what we made of it (owner, 28 Dec 2026). It took the
// place of /impact and kept its safety rules. Parents read it before they trust us with a child, so every promise
// must already be true in the app, every number is counted from content/training/programs.json, and no study's
// result is quoted: what a study found is not what our own plan has been shown to do.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('about')
  return { title: t('metaTitle'), description: t('lead') }
}

const DRILLS = TRAINING_PROGRAMS.flatMap(program => program.drills)
const countFrom = (source: string) => DRILLS.filter(drill => drill.source === source).length

/** The studies whose exercises we adapted under a named licence, each with three of its drills to show. */
const STUDIES = [
  { key: 'kids-rct', drills: ['a2-skater-hops', 'a3-single-leg-ball', 'a6-spider-crawl'] },
  { key: 'm11plus', drills: ['c1-jog', 'c11-plant-cut', 'c10-bounding'] },
  { key: 'knee-control', drills: ['c7-squat-heel', 'c12-lunge', 'c4-plank'] },
  { key: 'enrichment', drills: ['d1-half-turn', 'd3-1v1-gate', 'd4-striking'] },
] as const
const ADAPTED = STUDIES.reduce((sum, study) => sum + countFrom(study.key), 0)
const OWN = DRILLS.length - ADAPTED
// Every programme runs as long (tests/about-page.test.ts).
const WEEKS = TRAINING_PROGRAMS[0].weeks

const STEPS = ['read', 'choose', 'write', 'plan'] as const
const NOT_CLAIMED = ['official', 'endorsed', 'medical'] as const
const SAFETY = [
  { key: 'consent', icon: UsersRound },
  { key: 'private', icon: Lock },
  { key: 'health', icon: Bandage },
  { key: 'delete', icon: Trash2 },
] as const
const FAQ = ['who', 'rating', 'delete'] as const

// Not async on purpose, like PageHeader: useTranslations works in a server component.
export default function AboutPage() {
  const t = useTranslations('about')
  return (
    <main className="bds-page ab gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.about)}>
      <PreloadPhoto photo={PAGE_PHOTOS.about} />
      <PageHeader back={{ href: '/', label: t('back') }} />
      <section className="ab-hero gl-on-photo">
        <div className="ab-in">
          <p className="ab-kicker">{t('title')}</p>
          <h1><span>{t('heading1')}</span> <span>{t('heading2')}</span></h1>
          <p className="ab-lead">{t('lead')}</p>
        </div>
      </section>

      <div className="ab-body ab-in">
        <section className="gl-card ab-sum" aria-label={t('sum.label')}>
          <p><b className="gl-num">{DRILLS.length}</b> {t('sum.total')}</p>
          <div className="ab-bar" aria-hidden="true"><i style={{ flexGrow: ADAPTED }} /><i style={{ flexGrow: OWN }} /></div>
          <ul>
            <li><i className="is-adapted" aria-hidden="true" /><span><b className="gl-num">{t('sum.drills', { count: ADAPTED })}</b> {t('sum.adapted', { studies: STUDIES.length })}</span></li>
            <li><i className="is-own" aria-hidden="true" /><span><b className="gl-num">{t('sum.drills', { count: OWN })}</b> {t('sum.own')}</span></li>
          </ul>
        </section>

        <section aria-labelledby="ab-who">
          <h2 id="ab-who">{t('whoTitle')}</h2>
          <div className="ab-studies">
            {STUDIES.map(study => {
              const source = TRAINING_SOURCES[study.key]
              return <article key={study.key} className="ab-study">
                <div className="ab-pics">{study.drills.map(id => <span key={id}><Image alt="" fill sizes="(max-width: 760px) 33vw, 180px" src={drillImage(id)} unoptimized /></span>)}</div>
                <div className="ab-study-text">
                  <h3>{t(`studies.${study.key}.name`)}</h3>
                  <p className="ab-by"><b>{t(`studies.${study.key}.by`)}</b><br />{t(`studies.${study.key}.where`)}</p>
                  <p>{t('used', { count: countFrom(study.key), what: t(`studies.${study.key}.took`) })}</p>
                  <a aria-label={`${t('original')}: ${t(`studies.${study.key}.name`)}`} href={source.url} target="_blank" rel="noreferrer">{t('original')}<ExternalLink size={16} aria-hidden="true" /></a>
                  <small>{t('licence', { licence: namedLicence(source) ?? source.license })}</small>
                </div>
              </article>
            })}
          </div>
          <div className="gl-card ab-own">
            <h3>{t('own.title', { count: OWN })}</h3>
            <p>{t('own.body')}</p>
          </div>
        </section>

        <section className="gl-card" aria-labelledby="ab-how">
          <h2 id="ab-how">{t('howTitle')}</h2>
          <ol className="ab-steps">
            {STEPS.map((step, index) => <li key={step}>
              <span className="gl-num" aria-hidden="true">{index + 1}</span>
              <div><b>{t(`steps.${step}.title`, { weeks: WEEKS })}</b><p>{t(`steps.${step}.body`)}</p></div>
            </li>)}
          </ol>
        </section>

        <div className="ab-two">
          {CONTENT_REVIEW === 'draft' && <section className="gl-card" aria-labelledby="ab-checked">
            <span className="gl-status is-warn">{t('checked.status')}</span>
            <h2 id="ab-checked">{t('checked.title')}</h2>
            <p>{t('checked.body')}</p>
          </section>}
          <section className="gl-card" aria-labelledby="ab-not">
            <h2 id="ab-not">{t('not.title')}</h2>
            <ul>{NOT_CLAIMED.map(item => <li key={item}>{t(`not.${item}`)}</li>)}</ul>
          </section>
        </div>

        <section aria-labelledby="ab-safety">
          <h2 id="ab-safety">{t('safety.title')}</h2>
          <div className="gl-card">
            <ul className="ab-safety">
              {SAFETY.map(({ key, icon: Icon }) => <li key={key}>
                <span className="ab-icon"><Icon size={22} aria-hidden="true" /></span>
                <div><b>{t(`safety.rules.${key}.title`)}</b><p>{t(`safety.rules.${key}.copy`)}</p></div>
              </li>)}
            </ul>
            <div className="ab-faq">
              {FAQ.map(item => <details key={item}>
                <summary>{t(`faq.${item}.q`)}</summary>
                <p>{t(`faq.${item}.a`)}</p>
              </details>)}
            </div>
          </div>
        </section>

        {/* The owner's reasons, in their voice (29 Dec 2026). A contact channel joins them when there is one. */}
        <section className="gl-card" aria-labelledby="ab-us">
          <h2 id="ab-us">{t('us.title')}</h2>
          <figure className="ab-maker">
            <blockquote>
              <p>{t('us.quote')}</p>
              <p>{t('us.why')}</p>
              <p>{t('us.now')}</p>
            </blockquote>
            <figcaption><b>{t('us.name')}</b> · {t('us.role')}</figcaption>
          </figure>
          {/* "Seen all over the world" never stands without who decides it. */}
          <p className="ab-note">{t('us.note')}</p>
        </section>

        <Link href="/training/try" className="gl-btn gl-btn-primary ab-cta">{t('tryIt')}<ArrowRight size={18} aria-hidden="true" /></Link>
      </div>
    </main>
  )
}
