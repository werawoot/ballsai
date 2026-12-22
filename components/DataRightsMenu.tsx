'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import ExportData from './ExportData'

// `journal`: only for an adult while the journal is switched on (lib/measurement-journal.ts).
export default function DataRightsMenu({ userId, journal }: { userId: string; journal: boolean }) {
  const privacy = useTranslations('dataRights')
  return (
    <section className="pf-card" id="my-data">
      <h2 className="pf-card-title">{privacy('title')}</h2>
      <nav style={{ display: 'grid', gap: 12 }}>
        <Link className="pf-link" href="/profile/edit">{privacy('edit')}</Link>
        {journal && <Link className="pf-link" href="/progress#journal">{privacy('journal')}</Link>}
        <ExportData userId={userId} />
        <Link className="pf-link" href="/privacy#rights">{privacy('rights')}</Link>
        <a className="pf-link" href="#delete-data">{privacy('delete')}</a>
      </nav>
    </section>
  )
}
