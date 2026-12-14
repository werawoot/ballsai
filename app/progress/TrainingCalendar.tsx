import { calendar } from '@/lib/training/plan'
import type { TrainingHistory } from '@/lib/training/progress-data'
import { getTranslations } from 'next-intl/server'

import './calendar.css'

const symbols = { done: '✓', rest: 'Ⅱ', missed: '○', planned: '•', off: '–' }

export function TrainingCalendar({ locale, today, history, streak, t }: {
  locale: string; today: string; history: TrainingHistory; streak: number
  t: Awaited<ReturnType<typeof getTranslations<'challenge'>>>
}) {
  const days = calendar(today, history.enrollments, history.checkins)
  const dateLabel = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
  const label = (date: string) => dateLabel.format(new Date(date))
  const offset = (new Date(days[0].date).getUTCDay() + 6) % 7
  return <section className="pf-card">
    <h2 className="pf-card-title">{t('calendar')}</h2>
    <p className="pf-card-desc">{label(days[0].date)} — {label(days[29].date)}</p>
    <p>{t('stats', { count: days.filter(d => d.state === 'done').length, streak })}</p>
    <div className="tc-grid" aria-hidden="true">
      {Array.from({ length: 7 }, (_, i) => <small key={i}>{weekday.format(Date.UTC(2024, 0, i + 1))}</small>)}
    </div>
    <ol className="tc-grid">
      {Array.from({ length: offset }, (_, i) => <li key={i} aria-hidden="true" />)}
      {days.map(({ date, state }) => <li key={date} aria-current={date === today ? 'date' : undefined}
        aria-label={label(date) + ' ' + t(state)} title={label(date) + ' ' + t(state)} data-day={state}>
        <strong>{date.slice(-2)}</strong><br/>{symbols[state]}
      </li>)}
    </ol>
    <div className="tc-key">
      {(Object.keys(symbols) as (keyof typeof symbols)[]).map(key => <small key={key}><b data-day={key}>{symbols[key]}</b> {t(key)}</small>)}
    </div>
  </section>
}
