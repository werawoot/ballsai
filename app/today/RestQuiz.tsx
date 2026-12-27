'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import Image from 'next/image'
import { Check, X } from 'lucide-react'
import DrillMotion from '@/app/training/DrillMotion'
import { keepAnswer, readAnswer, type RestQuestion } from '@/lib/training/rest-quiz'
import { deviceStore } from '@/lib/training/saved-run'

type Choice = { id: string; name: string; image: string }
const never = () => () => {}

// One question on a rest day (lib/training/rest-quiz.ts). A wrong answer costs nothing: it shows the right one and
// how it is done, which is the point.
export default function RestQuiz({ userId, day, asks, drill, choices, streakSafe }: {
  userId: string; day: string; asks: RestQuestion['asks']; drill: Choice & { how: string; motion: string | null }; choices: Choice[]
  /** False when a session was missed this week: then a rest is not what keeps the days in a row. */
  streakSafe: boolean
}) {
  const t = useTranslations('todayPage.quiz')
  // Storage exists only in the browser, so an answer given earlier today shows after the first render.
  const kept = useSyncExternalStore(never, () => readAnswer(deviceStore, userId, day, drill.id), () => null)
  const [given, setGiven] = useState<string | null>(null)
  const answer = given ?? kept
  const result = useRef<HTMLParagraphElement>(null)
  // The pressed button is gone: focus goes to what it led to.
  useEffect(() => { if (given) result.current?.focus({ preventScroll: true }) }, [given])
  const choose = (id: string) => { keepAnswer(deviceStore, userId, day, drill.id, id); setGiven(id) }
  const right = answer === drill.id
  const picked = choices.find(choice => choice.id === answer)

  return <section className="td-quiz" aria-labelledby="td-quiz">
    <div className="td-quiz-top"><h2 id="td-quiz">{t(asks === 'picture' ? 'askPicture' : asks === 'pictures' ? 'askPictures' : 'askWords')}</h2><small>{t('label')}</small></div>
    {(answer || asks === 'picture') && <div className="td-quiz-img">{/* Whoever cannot see the picture is asked by the drill's words. */}
      <DrillMotion alt={drill.how} compact image={drill.image} motion={drill.motion} sizes="(max-width: 480px) 90vw, 420px" /></div>}
    {!answer && asks !== 'picture' && <p className="td-quiz-words">{drill.how}</p>}
    {!answer && <div className={asks === 'pictures' ? 'td-quiz-choices is-pictures' : 'td-quiz-choices'}>{choices.map(choice => <button key={choice.id} onClick={() => choose(choice.id)} type="button">
      {asks === 'pictures' ? <Image alt={choice.name} height={150} src={choice.image} unoptimized width={200} /> : choice.name}
    </button>)}</div>}
    {answer && <>
      <p className="td-quiz-result" ref={result} role="status" tabIndex={-1}><b>{t(right ? 'right' : 'wrong')}</b>{!right && picked && <span className="is-wrong"><X size={18} aria-hidden="true" />{picked.name}</span>}<span className="is-right"><Check size={18} aria-hidden="true" />{drill.name}</span></p>
      <p className="td-quiz-how"><b>{t('remember')}</b>{drill.how}</p>
    </>}
    <p className="td-quiz-foot">{t(answer ? 'again' : streakSafe ? 'optional' : 'skip')}</p>
  </section>
}
