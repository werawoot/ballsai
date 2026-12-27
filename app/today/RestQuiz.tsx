'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import { Check, X } from 'lucide-react'
import DrillMotion from '@/app/training/DrillMotion'
import { keepAnswer, readAnswer } from '@/lib/training/rest-quiz'
import { deviceStore } from '@/lib/training/saved-run'

type Choice = { id: string; name: string }
const never = () => () => {}

// One question on a rest day (lib/training/rest-quiz.ts). A wrong answer costs nothing: it shows the right one and
// how it is done, which is the point.
export default function RestQuiz({ userId, day, asks, drill, choices }: {
  userId: string; day: string; asks: 'picture' | 'words'; drill: Choice & { how: string; image: string; motion: string | null }; choices: Choice[]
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
    <div className="td-quiz-top"><h2 id="td-quiz">{t(asks === 'picture' ? 'askPicture' : 'askWords')}</h2><small>{t('label')}</small></div>
    {(answer || asks === 'picture') && <div className="td-quiz-img"><DrillMotion compact image={drill.image} motion={drill.motion} sizes="(max-width: 480px) 90vw, 420px" /></div>}
    {!answer && asks === 'words' && <p className="td-quiz-words">{drill.how}</p>}
    {!answer && <div className="td-quiz-choices">{choices.map(choice => <button key={choice.id} onClick={() => choose(choice.id)} type="button">{choice.name}</button>)}</div>}
    {answer && <>
      <p className="td-quiz-result" ref={result} role="status" tabIndex={-1}><b>{t(right ? 'right' : 'wrong')}</b>{!right && picked && <span className="is-wrong"><X size={18} aria-hidden="true" />{picked.name}</span>}<span className="is-right"><Check size={18} aria-hidden="true" />{drill.name}</span></p>
      <p className="td-quiz-how"><b>{t('remember')}</b>{drill.how}</p>
    </>}
    <p className="td-quiz-foot">{t(answer ? 'again' : 'optional')}</p>
  </section>
}
