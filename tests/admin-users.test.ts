import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import th from '@/messages/th.json'
import en from '@/messages/en.json'
import { accountSearch, accountSearchError, displayName } from '@/lib/admin-accounts'

// /admin/users (owner, 2 Dec 2026): find an account by its full email or the start of a name,
// see emails partly hidden, see the role; the organizer role is given only through the person's
// own request (sql/89), so this page links there and offers revoke, never a role switch.
// admin_find_accounts (sql/113) masks and audits; the page checks the query the same way first.

describe('what counts as a search', () => {
  it('takes one full email, or a name start of 2 to 60 characters', () => {
    expect(accountSearch(' Name@Gmail.com ')).toEqual({ kind: 'email', query: 'Name@Gmail.com' })
    expect(accountSearch('สมชาย')).toEqual({ kind: 'name', query: 'สมชาย' })
    expect(accountSearch('so')).toEqual({ kind: 'name', query: 'so' })
  })
  it('refuses a half email, one letter, or a very long name', () => {
    for (const typed of ['name@', '@gmail.com', 'a b@x.co', 's', 'ก'.repeat(61)]) expect(accountSearch(typed)).toEqual({ kind: 'invalid' })
    expect(accountSearch('')).toEqual({ kind: 'none' })
    expect(accountSearch(undefined)).toEqual({ kind: 'none' })
  })
})

describe('the database answers', () => {
  it('words the refusals and a missing function', () => {
    expect(accountSearchError({ message: 'SEARCH_INVALID' })).toBe('searchInvalid')
    expect(accountSearchError({ message: 'ADMIN_REQUIRED' })).toBe('adminRequired')
    expect(accountSearchError({ code: 'PGRST202', message: 'Could not find the function' })).toBe('notReady')
    expect(accountSearchError({ message: 'other' })).toBe('failed')
  })
  it('names a row by its account name, then its athlete name', () => {
    expect(displayName({ full_name: 'A', display_name: 'B' })).toBe('A')
    expect(displayName({ full_name: '', display_name: 'B' })).toBe('B')
    expect(displayName({ full_name: null, display_name: null })).toBe('')
  })
})

describe('the page', () => {
  const page = readFileSync('app/admin/users/page.tsx', 'utf8')
  it('searches only through admin_find_accounts, never reads emails from profiles itself', () => {
    expect(page).toContain("rpc('admin_find_accounts'")
    expect(page).not.toMatch(/from\('profiles'\)/)
  })
  it('gives no way to set a role, only the organizer queue and revoke', () => {
    expect(page).not.toMatch(/role:\s*'(admin|organizer)'/)
    expect(page).toContain('/admin/organizers')
  })
  it('is in the admin menu', () => {
    expect(readFileSync('app/admin/_components/AdminNavigation.tsx', 'utf8')).toContain("href: '/admin/users'")
  })
  it.each(['title', 'searchLabel', 'searchInvalid', 'empty', 'notReady', 'revokeHint'])('%s has Thai and English text', key => {
    expect((th.adminUsers as unknown as Record<string, string>)[key]).toBeTruthy()
    expect((en.adminUsers as unknown as Record<string, string>)[key]).toBeTruthy()
  })
})
