import { describe, expect, it } from 'vitest'
import { captchaSiteKey, captchaTrouble, withCaptcha } from '@/lib/captcha'

// T19: a CAPTCHA before an OTP is requested. It stays off until the owner sets the
// Turnstile site key, so shipping the code changes nothing on its own.
describe('captcha switch', () => {
  it('is off without a site key, or with a blank one', () => {
    expect(captchaSiteKey(undefined)).toBeNull()
    expect(captchaSiteKey('')).toBeNull()
    expect(captchaSiteKey('   ')).toBeNull()
  })

  it('is on with a site key, trimmed', () => {
    expect(captchaSiteKey(' 0x4AAAAAAAabc ')).toBe('0x4AAAAAAAabc')
  })
})

describe('auth options with a captcha token', () => {
  it('adds the token only when there is one, keeping the other options', () => {
    expect(withCaptcha({ emailRedirectTo: 'https://x/cb' }, null)).toEqual({ emailRedirectTo: 'https://x/cb' })
    expect(withCaptcha({ emailRedirectTo: 'https://x/cb' }, 'tok')).toEqual({ emailRedirectTo: 'https://x/cb', captchaToken: 'tok' })
    expect(withCaptcha(undefined, 'tok')).toEqual({ captchaToken: 'tok' })
    expect(withCaptcha(undefined, null)).toBeUndefined()
  })
})

// The box said only "cannot connect to the website" and the button stayed grey (owner, 27 Dec 2026). The codes are
// Cloudflare's (docs/research/supabase-captcha-turnstile-2026-09-29.md, finding 10).
describe('why the box did not pass', () => {
  it('is ours to put right when the address or the key is not known to Cloudflare', () => {
    for (const code of ['110100', '110110', '110200', '400020', '400021', '400070', 'render']) expect(captchaTrouble(code), code).toBe('site')
  })

  it('is the connection when the box could not be fetched', () => {
    for (const code of ['200500', 'load']) expect(captchaTrouble(code), code).toBe('blocked')
  })

  it('is worth another try in any other case, a code we do not know too', () => {
    for (const code of ['110600', '110620', '200100', '300030', '600010', '999999', undefined]) expect(captchaTrouble(code), String(code)).toBe('check')
    expect(captchaTrouble(110200)).toBe('site')
  })
})
