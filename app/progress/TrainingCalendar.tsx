import { calendar } from '@/lib/training/plan'
import type { TrainingHistory } from '@/lib/training/progress-data'
import { getTranslations } from 'next-intl/server'

const styles = {
  done: ['#16e06e', '✓'], rest: ['#e2eafa', 'Ⅱ'], missed: ['#ffe5cf', '○'],
  planned: ['#c2f5e4', '•'], off: ['#edf0ef', '–'],
} as const

export function TrainingCalendar({ today, history, streak, t }: {
  today: string; history: TrainingHistory; streak: number
  t: Awaited<ReturnType<typeof getTranslations<'challenge'>>>
}) {
  const days = calendar(today, history.enrollments, history.checkins)
  return <section className="pf-card">
    <h2 className="pf-card-title">{t('calendar')}</h2>
    <p className="pf-card-desc">{days[0].date} — {days[29].date}</p>
    <p>{t('stats', { count: days.filter(d => d.state === 'done').length, streak })}</p>
    <ol style={{ display:'grid', gridTemplateColumns:'repeat(6,1fr)', gap:5, padding:0, listStyle:'none' }}>
      {days.map(({ date, state }) => <li key={date} aria-current={date === today ? 'date' : undefined}
        aria-label={date + ' ' + t(state)} title={date + ' ' + t(state)}
        style={{ background:styles[state][0], color:'#0b1220', borderRadius:10, textAlign:'center', padding:'5px 0', outline:date === today ? '2px solid #0b1220' : undefined }}>
        <strong>{date.slice(-2)}</strong><br/>{styles[state][1]}
      </li>)}
    </ol>
    <div style={{display:'flex',flexWrap:'wrap',gap:10}}>
      {(Object.keys(styles) as (keyof typeof styles)[]).map(key => <small key={key}><b style={{background:styles[key][0],color:'#0b1220',padding:3}}>{styles[key][1]}</b> {t(key)}</small>)}
    </div>
  </section>
}
