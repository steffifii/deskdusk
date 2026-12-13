import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { auth } from '../api'
import { DEMO_ACCOUNTS } from '../api/auth'
import { Icon } from '../components/icons'
import { Button, ErrorBanner, Field, FullScreenLoader, Spinner, cx, inputClass } from '../components/ui'
import { useSession } from '../session/SessionContext'
import type { Me } from '../types/api'

const roleStyle: Record<string, string> = {
  Employee: 'bg-sky-100 text-sky-700',
  Manager: 'bg-blue-100 text-blue-700',
  Teacher: 'bg-orange-100 text-orange-700',
  Student: 'bg-amber-100 text-amber-800',
  'Centre admin': 'bg-fuchsia-100 text-fuchsia-700',
  'Platform admin': 'bg-violet-100 text-violet-700',
}

export default function LoginPage() {
  const { status, me, active, login, loginAsDemo } = useSession()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [demoError, setDemoError] = useState<unknown>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [resetDone, setResetDone] = useState(false)

  if (status === 'loading') return <FullScreenLoader />
  if (me) return <Navigate to={active ? active.dashboardRoute : '/choose'} replace />

  const go = (result: Me) => {
    const ctx = result.contexts.find((c) => c.key === result.activeContextKey)
    navigate(ctx ? ctx.dashboardRoute : '/choose', { replace: true })
  }

  const run = async (key: string, doLogin: () => Promise<Me>, setErr: (e: unknown) => void) => {
    setError(null)
    setDemoError(null)
    setBusy(key)
    try {
      go(await doLogin())
    } catch (err) {
      setErr(err)
    } finally {
      setBusy(null)
    }
  }

  // Demo buttons: one tap, no password, independent of the form below.
  const demoLogin = (demoEmail: string) => run(demoEmail, () => loginAsDemo(demoEmail), setDemoError)

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    run('form', () => login(email, password), setError)
  }

  const reset = async () => {
    setBusy('reset')
    await auth.resetDemoData()
    setBusy(null)
    setResetDone(true)
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-2">
      {/* Hero */}
      <div className="bg-day-to-dusk relative overflow-hidden px-6 pt-10 pb-16 text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="absolute -top-16 -right-16 size-64 rounded-full bg-yellow-200/40 blur-2xl" />
        <div className="relative flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-11 rounded-2xl ring-2 ring-white/40" />
          <span className="text-2xl font-extrabold tracking-tight">Workspace App</span>
        </div>
        <div className="relative mt-10 lg:mt-0">
          <h1 className="text-4xl leading-tight font-extrabold tracking-tight sm:text-5xl">
            Desks by day.
            <br />
            Classes by dusk.
          </h1>
          <p className="mt-3 max-w-md text-white/85">
            One shared space in Singapore. Companies book rooms and seats in the daytime; tuition centres teach in the evening.
          </p>
        </div>
        <p className="relative mt-6 hidden text-sm text-white/70 lg:block">Prototype · demo data only · no real payments</p>
      </div>

      {/* Sign in */}
      <div className="relative -mt-8 rounded-t-3xl bg-slate-50 px-4 pt-6 pb-10 sm:px-8 lg:mt-0 lg:flex lg:items-center lg:rounded-none">
        <div className="mx-auto w-full max-w-md">
          <h2 className="text-xl font-bold">Try a demo account</h2>
          <p className="mb-4 text-sm text-slate-500">One tap logs you straight in — no password needed.</p>

          <ul className="space-y-2">
            {DEMO_ACCOUNTS.map((a) => (
              <li key={a.email}>
                <button
                  type="button"
                  onClick={() => demoLogin(a.email)}
                  disabled={busy !== null}
                  className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-slate-300 active:scale-[.99] disabled:opacity-70"
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-slate-100 font-bold text-slate-600">
                    {a.fullName.split(' ').map((p) => p[0]).join('')}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{a.fullName}</span>
                      <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-bold', roleStyle[a.label])}>{a.label}</span>
                    </span>
                    <span className="block truncate text-sm text-slate-500">{a.description}</span>
                  </span>
                  {busy === a.email ? <Spinner className="size-5 text-slate-400" /> : <Icon name="chevronRight" className="size-5 text-slate-400" />}
                </button>
              </li>
            ))}
          </ul>
          {demoError ? <div className="mt-3"><ErrorBanner error={demoError} /></div> : null}

          <div className="my-6 flex items-center gap-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">
            <span className="h-px flex-1 bg-slate-200" /> or sign in with email <span className="h-px flex-1 bg-slate-200" />
          </div>

          <form onSubmit={onSubmit} className="space-y-3">
            <Field label="Email">
              <input className={inputClass} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ali@acme.test" required />
            </Field>
            <Field label="Password" hint="Demo accounts accept any password.">
              <input className={inputClass} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <ErrorBanner error={error} />
            <Button type="submit" className="w-full" loading={busy === 'form'}>
              Log in
            </Button>
          </form>

          <div className="mt-8 text-center text-sm text-slate-500">
            {resetDone ? (
              <span className="font-semibold text-emerald-700">Demo data restored ✓</span>
            ) : (
              <button onClick={reset} disabled={busy !== null} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 font-semibold hover:bg-slate-100">
                <Icon name="refresh" className="size-4" /> Reset demo data
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
