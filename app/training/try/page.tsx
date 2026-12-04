import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import PageHeader from '@/components/PageHeader'
import { glassSceneStyle, PAGE_PHOTOS } from '@/lib/stock-photos'
import { drillImage, say, sessionDrills, type Band } from '@/lib/training/content'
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

export default async function TryPage() {
  const [t, locale] = await Promise.all([getTranslations('training'), getLocale()])
  const programs: Record<string, TryProgram> = {}
  const choice: Record<string, string> = {}
  for (const band of BANDS) for (const goal of [...TRAINING_GOALS, null]) {
    const program = tryProgram(band, goal)
    choice[`${band}:${goal ?? ''}`] = program.id
    programs[program.id] ??= {
      id: program.id,
      title: say(program.title, locale),
      minutes: program.minutes,
      drills: sessionDrills(program).map(drill => ({ id: drill.id, image: drillImage(drill.id), name: say(drill.name, locale), dose: say(drill.dose, locale), how: say(drill.how, locale), seconds: drill.seconds })),
    }
  }

  return (
    <main className="bds-page ty gl gl-scene" style={glassSceneStyle(PAGE_PHOTOS.training)}>
      <PageHeader back={{ href: '/training', label: t('title') }} />
      <TryFlow
        bands={BANDS.map(band => ({ key: band, label: t(`bands.${band}`), ages: t(`try.bandAges.${band}`) }))}
        choice={choice}
        goals={TRAINING_GOALS.map(goal => ({ key: goal, label: t(`goals.options.${goal}.label`), hint: t(`goals.options.${goal}.hint`) }))}
        programs={programs}
      />
    </main>
  )
}
