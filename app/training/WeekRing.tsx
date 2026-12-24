import './week-ring.css'

// This week's sessions as a ring, one arc per planned session (owner, 24 Dec 2026: one number to come
// back for). The text beside it says the same, so the drawing itself is hidden from a screen reader.
export default function WeekRing({ done, planned, title, note }: { done: number; planned: number; title: string; note: string }) {
  const arc = 100 / planned
  const gap = planned > 1 ? Math.min(6, arc / 3) : 0
  return <div className={`week-ring${done >= planned ? ' is-full' : ''}`}>
    <svg aria-hidden="true" viewBox="0 0 100 100">
      {Array.from({ length: planned }, (_, index) => <circle className={index < done ? 'is-done' : undefined} cx="50" cy="50" key={index} pathLength={100} r="42" strokeDasharray={`${arc - gap} ${100 - arc + gap}`} strokeDashoffset={-(arc * index + gap / 2)} transform="rotate(-90 50 50)" />)}
      <text x="50" y="59">{done}/{planned}</text>
    </svg>
    <div><b>{title}</b><small>{note}</small></div>
  </div>
}
