import { Pitch } from './training/Stadium'
import type { Metadata } from 'next'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { ArrowRight, Bell, CalendarCheck, Flame, LineChart, Sparkles, Timer, Trophy } from 'lucide-react'
import BrandMark from '@/components/BrandMark'
import BrandWordmark from '@/components/BrandWordmark'
import { BACKDROP, STADIUM } from '@/lib/stock-photos'
import { TRAINING_PROGRAMS } from '@/lib/training/content'
import './glass.css'
import './home-glass.css'
import './home-train.css'

// The home page is the training app (owner, 9 Dec 2026): someone who opens DOENSAI should see at
// once that it is a football training tracker that makes them better every day. One big action
// (start training, no sign-up), what is free today, the personal AI coach as a paid add-on that is
// not built yet and says so ("เร็ว ๆ นี้", owner 9 Dec 2026), and the competition side as one way
// out to /compete. The phone on the right is a sample screen and is labelled one (AGENTS.md rule 8).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('homePage')
  return { title: { absolute: t('metaTitle') } }
}

// The shortest programme a person can start alone: the hero's minutes are never rounded down.
const SHORTEST_SESSION = Math.min(...TRAINING_PROGRAMS.filter(program => program.access === 'solo').map(program => program.minutes))

// The sample week on the phone: which days are trained, and today.
const SAMPLE_WEEK = ['done', 'done', 'rest', 'done', 'today', 'plan', 'rest'] as const

export default async function Home() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: cookiesToSet => cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
      },
    },
  )
  const [{ data: { user } }, t] = await Promise.all([supabase.auth.getUser(), getTranslations('homePage')])
  const days = t('phoneDays').split('|')

  const free = [
    { icon: CalendarCheck, title: t('freePlanTitle'), body: t('freePlanBody') },
    { icon: Timer, title: t('freeGuideTitle'), body: t('freeGuideBody') },
    { icon: LineChart, title: t('freeTrackTitle'), body: t('freeTrackBody') },
  ]

  return (
    <main className="hm hn gl gl-scene" style={BACKDROP ? { '--gl-backdrop-photo': `url(${BACKDROP.src})` } as React.CSSProperties : undefined}>
      <div className="hm-stage hn-stage" style={STADIUM ? { '--gl-stadium-photo': `url(${STADIUM.src})` } as React.CSSProperties : undefined}>
        <header className="hm-bar">
          <Link href="/" className="hm-logo" aria-label={t('logo')}>
            <BrandMark size={28} />
            <BrandWordmark />
          </Link>
          <nav className="hm-nav gl-panel" aria-label={t('menu')}>
            <Link href="/" aria-current="page" className="is-on">{t('navHome')}</Link>
            <Link href="/training">{t('navTrain')}</Link>
            <Link href="/compete">{t('navCompete')}</Link>
            <Link href="/impact">{t('navAbout')}</Link>
          </nav>
          <div className="hm-bar-end">
            {user ? <>
              <Link href="/notifications" className="hm-icon-btn" aria-label={t('bell')}><Bell size={22} aria-hidden="true" /></Link>
              <Link href="/profile" className="hm-login">{t('mine')}</Link>
            </> : <Link href="/login" className="hm-login">{t('login')}</Link>}
          </div>
        </header>

        <section className="hn-hero">
          <div className="hn-hero-text">
            <p className="hn-eyebrow">{t('eyebrow')}</p>
            <h1>
              <span className="hn-line">{t('titleLine1')}</span>
              <span className="hn-line hn-line-2">{t('titleLine2Before')} <span className="hn-big gl-num">{SHORTEST_SESSION}</span> {t('titleLine2After')}</span>
            </h1>
            <p className="hn-lead">{t('lead')}</p>
            <div className="hn-ctas">
              {user
                ? <>
                    <Link href="/today" className="gl-btn gl-btn-primary hn-cta">{t('today')}<ArrowRight size={20} aria-hidden="true" /></Link>
                    {/* Every role keeps its own home one tap away (AGENTS.md: each role uses its own features first). */}
                    <Link href="/profile" className="hn-signin">{t('mineHome')}</Link>
                  </>
                : <>
                    <Link href="/training/try" className="gl-btn gl-btn-primary hn-cta">{t('start')}<ArrowRight size={20} aria-hidden="true" /></Link>
                    <span className="hn-cta-note">{t('startNote')}</span>
                  </>}
            </div>
          </div>

          {/* A sample of the training screen, drawn here, labelled a sample: no real athlete. */}
          <figure className="hn-phone" aria-label={t('phoneLabel')}>
            <div className="hn-phone-screen">
              <Pitch pose="today" label={t('illustration')} />
              <span className="gl-status is-warn hn-phone-sample">{t('phoneSample')}</span>
              <small className="hn-phone-kicker">{t('phoneToday')}</small>
              <b className="hn-phone-title">{t('phoneSession')}</b>
              <span className="hn-phone-meta">{t('phoneMinutes')}</span>
              <div className="hn-phone-streak"><Flame size={22} aria-hidden="true" /><span><small>{t('phoneStreak')}</small><b>{t('phoneStreakDays')}</b></span></div>
              <small className="hn-phone-kicker">{t('phoneWeek')}</small>
              <ol className="hn-phone-week">
                {SAMPLE_WEEK.map((state, index) => <li key={index} className={`is-${state}`}><span>{days[index]}</span><i aria-hidden="true" /><span className="hm-sr">{t(`phoneDayState.${state}`)}</span></li>)}
              </ol>
              <span className="hn-phone-btn" aria-hidden="true">{t('phoneStart')}</span>
            </div>
          </figure>
        </section>
      </div>

      <div className="hn-body">
        <section className="hn-free" aria-labelledby="hn-free-title">
          <h2 id="hn-free-title">{t('freeTitle')}</h2>
          <ul className="hn-free-list">
            {free.map(item => <li key={item.title} className="gl-card">
              <span className="hn-free-icon"><item.icon size={26} aria-hidden="true" /></span>
              <b>{item.title}</b>
              <span>{item.body}</span>
            </li>)}
          </ul>
        </section>

        <section className="hn-ai gl-card" aria-labelledby="hn-ai-title">
          <span className="hn-ai-icon"><Sparkles size={28} aria-hidden="true" /></span>
          <div>
            <span className="gl-status is-warn">{t('aiBadge')}</span>
            <h2 id="hn-ai-title">{t('aiTitle')}</h2>
            <p>{t('aiBody')}</p>
            <small>{t('aiNote')}</small>
          </div>
        </section>

        <section className="hn-steps gl-card" aria-labelledby="hn-steps-title">
          <h2 id="hn-steps-title">{t('stepsTitle')}</h2>
          <ol>
            <li><span className="gl-num" aria-hidden="true">1</span><span><b>{t('step1')}</b><small>{t('step1Hint')}</small></span></li>
            <li><span className="gl-num" aria-hidden="true">2</span><span><b>{t('step2')}</b><small>{t('step2Hint')}</small></span></li>
            <li><span className="gl-num" aria-hidden="true">3</span><span><b>{t('step3')}</b><small>{t('step3Hint')}</small></span></li>
          </ol>
          <Link href={user ? '/today' : '/training/try'} className="gl-btn gl-btn-primary">{user ? t('today') : t('start')}<ArrowRight size={18} aria-hidden="true" /></Link>
        </section>

        <section className="hn-compete" aria-labelledby="hn-compete-title">
          <Trophy size={30} aria-hidden="true" />
          <div>
            <h2 id="hn-compete-title">{t('competeTitle')}</h2>
            <p>{t('competeBody')}</p>
          </div>
          <Link href="/compete" className="gl-btn gl-btn-secondary hn-compete-cta">{t('competeCta')}<ArrowRight size={18} aria-hidden="true" /></Link>
          <Link href="/dashboard" className="hn-organizer">{t('organizer')}</Link>
        </section>

        <footer className="hm-foot">
          <span>{t('footName')}</span>
          <span>{t('footPromise')} · <Link href="/privacy">{t('privacy')}</Link> · <Link href="/terms">{t('terms')}</Link></span>
        </footer>
      </div>
    </main>
  )
}
