import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { getLocale, getTranslations } from 'next-intl/server'
import OutsideBrowser from '@/components/OutsideBrowser'
import PageHeader from '@/components/PageHeader'
import { inAppBrowser, openOutside, OUTSIDE_PARAM } from '@/lib/in-app-browser'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import { drillImage, drillMotion, say, sessionDrills, type Band } from '@/lib/training/content'
import { TRAINING_GOALS } from '@/lib/training/goals'
import { tryProgram } from '@/lib/training/try'
import TryFlow, { type TryProgram } from './TryFlow'
import '../../glass.css'
import './try.css'

// The first session without an account (owner, 3 Dec 2026: training first, and a first session
// anyone can try before signing up). Two answers pick a programme, then a guided timer runs its drills. No
// sign-in, no database, no storage: the page reads only the reviewed content file. In the light
// glass design (ADR-014; owner, 3 Dec 2026: our own colours), with big numbers for the mood.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('training.try')
  return { title: t('metaTitle') }
}

const BANDS: Band[] = ['u10_u13', 'u14_u17']

// Four plain answers (owner, 9 Dec 2026: every age, said simply). Content exists for two bands
// only, so under 10 trains on the younger band and 18+ on the older, the same as bandForAge in
// lib/training/content.ts; each answer says which programme it gets and why.
const AGE_CHOICES: { key: 'under10' | 'from10' | 'from14' | 'adult'; band: Band }[] = [
  { key: 'under10', band: 'u10_u13' },
  { key: 'from10', band: 'u10_u13' },
  { key: 'from14', band: 'u14_u17' },
  { key: 'adult', band: 'u14_u17' },
]

export default async function TryPage(props: { searchParams: Promise<{ [OUTSIDE_PARAM]?: string }> }) {
  const [t, locale, agent, params] = await Promise.all([getTranslations('training'), getLocale(), headers(), props.searchParams])
  // A try is kept in this browser until sign-up, and Google sign-in leaves LINE's browser: so the way
  // out is offered before training, not after it.
  const app = inAppBrowser(agent.get('user-agent'))
  const programs: Record<string, TryProgram> = {}
  const choice: Record<string, string> = {}
  for (const band of BANDS) for (const goal of [...TRAINING_GOALS, null]) {
    const program = tryProgram(band, goal)
    choice[`${band}:${goal ?? ''}`] = program.id
    programs[program.id] ??= {
      id: program.id,
      title: say(program.title, locale),
      minutes: program.minutes,
      drills: sessionDrills(program).map(drill => ({ id: drill.id, image: drillImage(drill.id), motion: drillMotion(drill.id), name: say(drill.name, locale), dose: say(drill.dose, locale), how: say(drill.how, locale), seconds: drill.seconds })),
    }
  }

  return (
    <main className="bds-page ty gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader back={{ href: '/training', label: t('title') }} />
      <TryFlow
        bands={AGE_CHOICES.map(choice => ({ key: choice.key, band: choice.band, ages: t(`try.ageChoice.${choice.key}`), note: t(`try.ageNote.${choice.key}`) }))}
        choice={choice}
        notice={app && <OutsideBrowser app={app} href={openOutside('/training/try')} tried={params[OUTSIDE_PARAM] === '1'} why="try" />}
        goals={TRAINING_GOALS.map(goal => ({ key: goal, label: t(`goals.options.${goal}.label`), hint: t(`goals.options.${goal}.hint`) }))}
        programs={programs}
      />
    </main>
  )
}
