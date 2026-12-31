import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Check, Search } from 'lucide-react'
import Pagination from '@/components/Pagination'
import type { ResultTournament } from '@/lib/match-results-dashboard'

// The tournament a result is recorded for. One page of tournaments at a time with a name
// search, because an admin chooses from every tournament in the country. A plain GET form
// and links, so it works before any script loads. Not async, like Pagination.
export default function TournamentPicker({ tournaments, selectedId, page, hasNext, search }: {
  tournaments: ResultTournament[]
  selectedId: string
  page: number
  hasNext: boolean
  search: string
}) {
  const t = useTranslations('matchResults')
  const href = (id: string) => {
    const query = new URLSearchParams({ tournament: id })
    if (search) query.set('q', search)
    if (page > 1) query.set('page', String(page))
    return `/dashboard/results?${query.toString()}`
  }
  return (
    <section aria-labelledby="result-tournament-picker" className="gp-card">
      <h2 id="result-tournament-picker" className="gp-title">{t('pickerTitle')}</h2>
      <form action="/dashboard/results" method="get" role="search" className="mr-find">
        <label htmlFor="result-tournament-search">{t('searchLabel')}</label>
        <input id="result-tournament-search" name="q" defaultValue={search} placeholder={t('searchPlaceholder')} className="gp-input" />
        <button type="submit" className="ui-btn ui-btn-ghost ui-btn-sm">
          <Search size={16} aria-hidden="true" />{t('searchButton')}
        </button>
      </form>
      {tournaments.length === 0
        ? <p className="gp-muted">{t('empty')}</p>
        : <ul className="mr-options">
          {tournaments.map(tournament => {
            const selected = tournament.id === selectedId
            return <li key={tournament.id}>
              <Link href={href(tournament.id)} aria-current={selected ? 'true' : undefined}>
                <span>{tournament.name}</span>
                {selected && <Check size={18} aria-hidden="true" />}
              </Link>
            </li>
          })}
        </ul>}
      <Pagination basePath="/dashboard/results" page={page} hasNext={hasNext} params={{ q: search, tournament: selectedId }} />
    </section>
  )
}
