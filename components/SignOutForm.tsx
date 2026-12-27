'use client'

import type { FormEvent, ReactNode } from 'react'
import { forgetPhone } from '@/lib/training/reminder'

// Signing out also stops the training reminders on this phone (sql/129): the next person to use it is not reminded of
// somebody else's training. At most a second and a half, and with no signal the person is signed out all the same.
export default function SignOutForm({ children }: { children: ReactNode }) {
  const leave = async (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget
    event.preventDefault()
    await Promise.race([forgetPhone().catch(() => {}), new Promise(done => setTimeout(done, 1500))])
    form.submit()
  }
  return <form action="/auth/signout" method="POST" onSubmit={leave}>{children}</form>
}
