import { useTranslations } from 'next-intl'
import { tryClock } from '@/lib/training/try'
import type { lastSeven } from '@/lib/training/stadium'
import styles from './stadium.module.css'

// A generated picture of a person: allowed by the owner (AGENTS.md rule 7, 20 Dec 2026) only
// with the visible label, so it is never taken for a real athlete. Keep the label.
export function Pitch({ pose, label }: { pose: 'today' | 'run' | 'win'; label: string }) {
  return <div aria-hidden="true" className={styles.pitch + ' ' + styles[pose]}>
    {/* The first picture of / and /today; the other poses come later in a visit. */}
    {pose === 'today' && <link as="image" fetchPriority="high" href="/training/stadium-today.webp" rel="preload" />}
    <span className={styles.tag}>{label}</span>
  </div>
}

export function FlipClock({ left, label, remaining, rest }: {
  left: number; label: string; remaining: number; rest?: boolean
}) {
  const clock = tryClock(left).padStart(5, '0')
  return <div role="timer" aria-label={label} className={styles.clock}>
    <div className={styles.tiles} aria-hidden="true">
      {Array.from(clock, (digit, i) => digit === ':'
        ? <span key="separator">:</span>
        : <b key={i}><span key={digit}>{digit}</span></b>)}
    </div>
    <div className={styles.track} aria-hidden="true">
      <div style={{ width: Math.min(100, Math.max(0, remaining)) + '%', background: rest ? '#ef841a' : undefined }} />
    </div>
  </div>
}

export function RecordedWeek({ days }: { days: ReturnType<typeof lastSeven> }) {
  const t = useTranslations('todayPage')
  const max = Math.max(1, ...days.map(day => day.seconds ?? 0))
  return <figure className={styles.week}>
    <figcaption>{t('recordedWeek')}</figcaption>
    <ol>{days.map(({ weekday, seconds }) => <li key={weekday}>
      <small>{seconds == null ? '—' : tryClock(seconds)}</small>
      <div style={{ height: (seconds ?? 0) / max * 52 }} />
      {t(`days.d${weekday as 0 | 1 | 2 | 3 | 4 | 5 | 6}`)}
    </li>)}</ol>
    {days.some(day => day.seconds == null) && <small>{t('missingTime')}</small>}
  </figure>
}
