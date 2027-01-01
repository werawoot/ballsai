import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { withFallback, type Locale } from '@/i18n/config'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import AboutPage from '@/app/about/page'
import { CONTENT_REVIEW, TRAINING_PROGRAMS, TRAINING_SOURCES, namedLicence } from '@/lib/training/content'

// The top bar's language switch asks for a router.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))

// /about (owner, 28 Dec 2026): where the training comes from, whose knowledge it is and what we made of it.
const THAI = /[ก-ฺเ-๛]/
const render = (locale: Locale) =>
  renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>, {
    locale, messages: locale === 'th' ? th : withFallback(en, th), timeZone: 'Asia/Bangkok',
  } as never, createElement(AboutPage)))
const lines = (html: string) => html.replace(/<[^>]*>/g, '\n').split('\n').map(line => line.trim()).filter(Boolean)
const words = (html: string) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ')

const drills = TRAINING_PROGRAMS.flatMap(program => program.drills)
const used = Object.entries(TRAINING_SOURCES).map(([key, source]) => ({ key, source, count: drills.filter(drill => drill.source === key).length })).filter(item => item.count > 0)
const studies = used.filter(item => namedLicence(item.source))
const adapted = studies.reduce((sum, item) => sum + item.count, 0)

describe('the about page', () => {
  it('reads in English for an English reader', () => {
    // The language switch offers Thai in Thai.
    expect(lines(render('en')).filter(line => THAI.test(line))).toEqual(['ไทย', expect.stringContaining('ลบข้อมูลของฉัน')])
  })

  it('counts the drills from the programmes themselves', () => {
    const text = words(render('th'))
    expect(text).toContain(`${drills.length} ท่าฝึกในแอป`)
    expect(text).toContain(`${adapted} ท่า ต่อยอดจากงานวิจัย ${studies.length} ชิ้น`)
    expect(text).toContain(`${drills.length - adapted} ท่า เราออกแบบเอง`)
    expect([...new Set(TRAINING_PROGRAMS.map(program => program.weeks))]).toEqual([8])
    expect(text).toContain('จัดเป็นแผน 8 สัปดาห์')
  })

  it('names every study a drill comes from, how many drills, its licence and the original', () => {
    const cards = render('th').split('<article').slice(1).map(card => card.split('</article>')[0])
    expect(cards.length).toBe(studies.length)
    for (const { key, source, count } of studies) {
      const card = cards.find(html => html.includes(`href="${source.url}"`))
      expect(card, key).toBeTruthy()
      expect(words(card!), key).toContain(source.author.split(' ')[0])
      expect(words(card!), key).toContain(`${count} ท่า`)
      expect(words(card!), key).toContain(namedLicence(source)!)
      const pictures = [...card!.matchAll(/training\/drills\/([\w-]+)\.webp/g)].map(match => match[1])
      expect(pictures.length, key).toBe(3)
      for (const id of pictures) expect(drills.find(drill => drill.id === id)?.source, id).toBe(key)
    }
  })

  it('says that no licensed coach has checked the plans for as long as that is so', () => {
    expect(words(render('th')).includes('ยังไม่มีโค้ชที่มีใบอนุญาตตรวจ')).toBe(CONTENT_REVIEW === 'draft')
  })

  it('claims no official programme, no endorsement and no medical advice', () => {
    const text = words(render('th'))
    for (const phrase of ['ไม่ใช่โปรแกรมทางการของ FIFA', 'ผู้วิจัยไม่ได้ร่วมทำหรือรับรอง', 'ไม่ใช่คำแนะนำทางการแพทย์']) expect(text).toContain(phrase)
  })

  // /impact said that no health data is kept and that everything is deleted. Neither is so, and the weight is no longer asked for or kept (sql/137);
  // results of matches played stay without the name (DeleteMyDataSection), so the page says exactly that.
  it('promises no more about children\'s data than the app does', () => {
    for (const locale of ['th', 'en'] as const) expect(words(render(locale))).not.toMatch(/ไม่เก็บข้อมูลสุขภาพ|ข้อมูลนักกีฬาทั้งหมด|No health data|Everything about the athlete/)
    expect(`${th.about.safety.rules.health.copy} ${en.about.safety.rules.health.copy}`).not.toMatch(/น้ำหนัก|weight/)
    expect(th.about.safety.rules.delete.copy).toContain('ผลแข่งที่เคยลงเล่นยังอยู่')
  })

  it('says who makes DOENSAI, without a company that is not registered yet', () => {
    const text = words(render('th'))
    for (const phrase of Object.values(th.about.us)) expect(text).toContain(phrase)
    expect(text).not.toContain('บริษัท')
    expect(words(render('en'))).not.toMatch(/\bcompany\b/i)
  })

  it("keeps the four safety rules and the parents' questions of the page it replaced", () => {
    const html = render('th').replaceAll('&quot;', '"')
    for (const rule of Object.values(th.about.safety.rules)) expect(html).toContain(rule.copy)
    expect(html.split('<details').length - 1).toBe(3)
  })
})
