import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it } from 'vitest'
import th from '@/messages/th.json'
import { DrillDemo } from '@/app/training/DrillMotion'

const html = (motion: string) => renderToStaticMarkup(createElement(NextIntlClientProvider as ComponentType<never>,
  { locale: 'th', messages: th, timeZone: 'Asia/Bangkok' } as never,
  createElement(DrillDemo, { drill: { id: 'b1', image: '/still.webp', motion, how: 'คลึงบอล' }, moving: true })))

describe('the drill on the timer screen', () => {
  it('that moves is the one picture, over its still, and nothing else is drawn', () => {
    const moving = html('/loop.mp4')
    expect(moving).toContain('src="/still.webp"')
    expect(moving).toMatch(/<video[^>]*playsInline=""[^>]*preload="none"[^>]*src="\/loop\.mp4"/)
    expect(moving).not.toContain('ภาพประกอบ')
  })
})
