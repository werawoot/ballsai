'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase'
import { fetchAthleteAge } from '@/lib/athlete-private'

type Entry = { measured_on: string; weight_kg: number; waist_cm: number }
const day = 86400000

export default function MeasurementJournal({ today, userId, accepted }: { accepted: boolean; today: string; userId: string }) {
  const t = useTranslations('journal')
  const [consented, setConsented] = useState(accepted)
  const [rows, setRows] = useState<Entry[] | null>(null)
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const start = new Date(Date.parse(today) - 29 * day).toISOString().slice(0, 10)
  const current = rows?.find(row => row.measured_on === date)

  async function sync(action: 'accept' | 'withdraw' | 'open' | 'save' | 'remove', form?: FormData) {
    if (busy) return
    setBusy(true)
    setStatus('')
    try {
      const client = createClient()
      if (action === 'withdraw') {
        await client.from('measurement_consent').delete().eq('user_id', userId).select('version').single().throwOnError()
        setRows(null)
        setConsented(false)
        setStatus(t('removed'))
        return
      }
      if ((action === 'open' || action === 'accept') && ((await fetchAthleteAge(client, userId)) ?? 0) < 18) {
        setStatus(t('adult'))
        return
      }
      if (action === 'accept') {
        await client.from('measurement_consent').insert({ version: 'v1' }).throwOnError()
        setConsented(true)
      }
      const table = () => client.from('training_measurements')
      if (action === 'save' && form) {
        await table().upsert({ user_id: userId, measured_on: date,
          weight_kg: Number(form.get('weight_kg')), waist_cm: Number(form.get('waist_cm')) },
          { onConflict: 'user_id,measured_on' }).select('measured_on').single().throwOnError()
      } else if (action === 'remove') {
        await table().delete().eq('user_id', userId).eq('measured_on', date).select('measured_on').single().throwOnError()
      }
      const { data } = await table().select('measured_on,weight_kg,waist_cm')
        .eq('user_id', userId).gte('measured_on', start).lte('measured_on', today).order('measured_on').throwOnError()
      setRows(data)
      if (action === 'save' || action === 'remove') setStatus(t(action === 'save' ? 'saved' : 'removed'))
    } catch {
      setStatus(t('error'))
    } finally {
      setBusy(false)
    }
  }

  return <section className="pf-card">
    <h2 className="pf-card-title">{t('title')}</h2>
    <p className="pf-card-desc">{t('privacy')}</p>
    {!consented ? <form method="post" onSubmit={event => {
      event.preventDefault()
      void sync('accept')
    }}>
      <label><input type="checkbox" required disabled={busy} /> {t('consent')}</label>
      <button type="submit" disabled={busy} className="pf-btn pf-btn-primary">{t('open')}</button>
    </form> : !rows ? <button className="pf-btn pf-btn-ghost" disabled={busy} onClick={() => sync('open')}>{t('open')}</button> :
      <>
        <form method="post" key={date + Boolean(current)} onSubmit={event => {
          event.preventDefault()
          void sync('save', new FormData(event.currentTarget))
        }}>
          <fieldset disabled={busy} style={{ display:'grid', gap:12, border:0, padding:0, minWidth:0 }}>
            <label>{t('date')} <input type="date" required min={start} max={today} value={date} onChange={e => { setDate(e.target.value); setStatus('') }} /></label>
            {(['weight_kg','waist_cm'] as const).map(field => <label key={field}>{t(field)} <input style={{padding:8,border:'1px solid #82968b',borderRadius:8,width:105}} name={field} type="number" inputMode="decimal" min="1" max="999" step="0.1" required defaultValue={current?.[field]} /></label>)}
            <button className="pf-btn pf-btn-primary">{t(current ? 'update' : 'save')}</button>
            {current && <button type="button" className="pf-btn pf-btn-ghost" onClick={() => { if (window.confirm(t('confirm'))) void sync('remove') }}>{t('remove')}</button>}
          </fieldset>
        </form>
        {rows.length < 2 ? <p className="pf-note">{t('need')}</p> :
          (['weight_kg','waist_cm'] as const).map(field => {
            const values = rows.map(row => row[field])
            const min = Math.min(...values), span = Math.max(...values) - min
            const delta = values[values.length - 1] - values[0]
            const points = rows.map(row => ({
              x: 6 + 288 * (Date.parse(row.measured_on) - Date.parse(start)) / (29 * day),
              y: span ? 82 - 74 * (row[field] - min) / span : 45
            }))
            return <figure key={field} style={{margin:'20px 0'}}>
              <figcaption><strong>{t(field)}</strong> {values[0]} → {values[values.length-1]} ({delta > 0 ? '+' : ''}{delta.toFixed(1)})</figcaption>
              <svg viewBox="0 0 300 90" role="img" aria-label={t(field)} style={{width:'100%',background:'#eef9f4',borderRadius:12}}>
                <polyline points={points.map(p => p.x + ',' + p.y).join(' ')} fill="none" stroke="#08744f" strokeWidth="2"/>
                {points.map((p,i) => <circle key={rows[i].measured_on} cx={p.x} cy={p.y} r="4" fill="#0b2532"><title>{rows[i].measured_on} · {values[i]}</title></circle>)}
              </svg>
              <small>{start} — {today}</small>
            </figure>
          })}
        <button disabled={busy} className="pf-btn pf-btn-ghost" onClick={() => { setRows(null); setStatus('') }}>{t('hide')}</button>
      </>}
    {consented && <button type="button" disabled={busy} className="pf-btn pf-btn-ghost"
      onClick={() => { if (window.confirm(t('confirmWithdraw'))) void sync('withdraw') }}>{t('withdraw')}</button>}
    <p role="status">{busy ? t('busy') : status}</p>
  </section>
}
