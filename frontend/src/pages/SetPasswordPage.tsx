import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { setup } from '../api'
import { MovingGradient } from '../brand/MovingGradient'
import { Logo } from '../components/AppShell'
import { PasswordForm } from '../components/PasswordForm'
import { ErrorBanner } from '../components/ui'
import { useSession } from '../session/SessionContext'

/** Opened from the link the admin sends: /set-password#token. */
export default function SetPasswordPage() {
  const { status, logout } = useSession()
  const [token] = useState(() => window.location.hash.slice(1))
  const [done, setDone] = useState(false)
  // don't leave the link's secret in the address bar
  useEffect(() => window.history.replaceState(window.history.state, '', window.location.pathname), [])

  const save = async (next: string) => {
    await setup.setPassword(token, next)
    // someone else may still be logged in on this computer
    if (status === 'authenticated') await logout()
    setDone(true)
  }

  return (
    <div data-side="day" className="sky-theme relative isolate min-h-dvh">
      <div className="fixed inset-0 -z-10">
        <MovingGradient side="day" calm pearl />
        <div aria-hidden="true" className="absolute inset-0 bg-[#f7f6f6]/[.3]" />
      </div>
      <div className="mx-auto max-w-md px-4 py-8">
        <Logo className="mb-8" />
        <div className="surface rounded-[26px] p-5 sm:p-6">
          <h1 className="mb-5 font-display text-[2rem] leading-tight">{done ? 'Your password is set' : 'Choose your password'}</h1>
          {done ? (
            <Link to="/login" className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand-600 font-semibold text-white hover:brightness-110">
              Log in
            </Link>
          ) : token ? (
            <PasswordForm submitLabel="Save password" onSubmit={save} />
          ) : (
            <ErrorBanner error="This link is incomplete. Open the whole link you were sent, or ask DeskDusk for a new one." />
          )}
        </div>
      </div>
    </div>
  )
}
