'use client'

import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'

export type TeamRecord = 'notes' | 'minutes' | 'skills'

// The coach's "บันทึก" tab: a note, minutes played or skills, one at a time (owner, 1 Jan 2027). Each was a
// form of its own with the whole team's names, one under the other. All of them stay in the page, so what is
// half written is still there after looking at another.
export default function RecordPicker({ parts }: { parts: { key: TeamRecord; panel: ReactNode }[] }) {
  const t = useTranslations('teamPage.records')
  const [picked, setPicked] = useState<TeamRecord | null>(null)
  const open = (parts.find(({ key }) => key === picked) ?? parts[0])?.key
  return <>
    {parts.length > 1 && <div className="tp-records" role="group" aria-label={t('label')}>
      {parts.map(({ key }) => <button type="button" key={key} aria-pressed={key === open} data-record={key} onClick={() => setPicked(key)}>{t(key)}</button>)}
    </div>}
    {parts.map(({ key, panel }) => <div className="tp-record" hidden={key !== open} key={key}>{panel}</div>)}
  </>
}
