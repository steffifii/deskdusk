import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { auth } from '../api'
import { DEMO_ACCOUNTS } from '../api/auth'
import { Icon } from '../components/icons'
import { Button, ErrorBanner, Field, FullScreenLoader, Spinner, cx, inputClass } from '../components/ui'
import { useSession } from '../session/SessionContext'
import type { Me } from '../types/api'

const roleStyle: Record<string, string> = {
  Employee: 'bg-sky-100 text-sky-900',
  Manager: 'bg-blue-100 text-blue-900',
  Teacher: 'bg-evening/10 text-evening',
  Student: 'bg-amber-100 text-amber-900',
  'Centre admin': 'bg-cyan-100 text-cyan-900',
  'Platform admin': 'bg-accent/10 text-[#b3121d]',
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
      {/* Day-to-dusk sky: full bleed on the left (a header on phones), with a soft wave where it meets the page */}
      <div className="relative overflow-hidden bg-[linear-gradient(180deg,#0284c7_0%,#0369a1_45%,#1e3a8a_100%)] text-white lg:sticky lg:top-0 lg:h-dvh">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {/* bright morning sky glow, kept away from the text */}
          <div className="absolute -top-32 -right-24 size-[30rem] rounded-full bg-[radial-gradient(closest-side,rgb(56_189_248/.75),transparent)]" />
          <div className="absolute top-1/3 -right-40 size-[26rem] rounded-full bg-[radial-gradient(closest-side,rgb(14_165_233/.45),transparent)]" />
          {/* clouds, low on the left */}
          <svg className="absolute bottom-[12%] -left-8 hidden w-[55%] max-w-md lg:block" viewBox="0 0 400 160" fill="#fff">
            <g opacity=".16">
              <ellipse cx="120" cy="110" rx="110" ry="34" />
              <circle cx="90" cy="88" r="34" />
              <circle cx="145" cy="76" r="44" />
              <circle cx="195" cy="96" r="30" />
            </g>
            <g opacity=".1">
              <ellipse cx="300" cy="140" rx="90" ry="20" />
              <circle cx="285" cy="124" r="24" />
              <circle cx="320" cy="118" r="28" />
            </g>
          </svg>
          {/* dusk: a small moon and stars near the bottom */}
          <svg className="absolute right-[18%] bottom-[9%] hidden w-28 lg:block" viewBox="0 0 120 80">
            <mask id="login-moon">
              <rect width="120" height="80" fill="#fff" />
              <circle cx="74" cy="30" r="17" fill="#000" />
            </mask>
            <circle cx="62" cy="38" r="18" fill="#fff" fillOpacity=".92" mask="url(#login-moon)" />
            <circle cx="14" cy="18" r="2" fill="#fff" fillOpacity=".85" />
            <circle cx="104" cy="62" r="2.2" fill="#fff" fillOpacity=".8" />
            <circle cx="28" cy="66" r="1.4" fill="#fff" fillOpacity=".7" />
            <circle cx="110" cy="12" r="1.4" fill="#fff" fillOpacity=".7" />
          </svg>
        </div>

        <div className="relative px-6 pt-10 pb-16 sm:px-10 lg:flex lg:h-full lg:flex-col lg:justify-center lg:px-16 lg:pb-10 xl:px-20">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/40 backdrop-blur">
              <svg viewBox="0 0 64 64" className="size-8" aria-hidden="true">
                <path d="M19 40a13 13 0 0 1 26 0Z" fill="#fff" />
                <rect x="11" y="40" width="42" height="4" rx="2" fill="#fff" />
                <rect x="20" y="48" width="24" height="3" rx="1.5" fill="#fff" fillOpacity=".55" />
              </svg>
            </span>
            <span className="text-2xl font-extrabold tracking-tight">DeskDusk</span>
          </div>
          <h1 className="mt-10 text-[2.5rem] leading-[1.05] font-extrabold tracking-tight sm:text-6xl lg:mt-12 lg:text-[3.5rem] xl:text-[3.75rem]">
            Desks by day.
            <br />
            <span className="text-[#bae6fd]">Classes by dusk.</span>
          </h1>
          <p className="mt-6 hidden max-w-md text-lg leading-relaxed text-white lg:block">
            One shared space in Singapore. Companies book rooms and seats in the daytime; tuition centres teach in the evening.
          </p>
        </div>

        {/* the curved edge: along the bottom on phones, down the right side on laptops */}
        <svg aria-hidden="true" className="absolute inset-x-0 -bottom-px h-10 w-full lg:hidden" viewBox="0 0 400 40" preserveAspectRatio="none">
          <path d="M0 40 V22 C 80 2, 160 2, 230 18 S 350 34, 400 10 V40 Z" fill="#f8fbff" />
        </svg>
        <svg aria-hidden="true" className="absolute inset-y-0 -right-px hidden h-full w-16 lg:block" viewBox="0 0 64 800" preserveAspectRatio="none">
          <path d="M64 0 H40 C 8 120, 8 260, 34 400 S 62 660, 30 800 H64 Z" fill="#f8fbff" />
        </svg>
      </div>

      {/* Sign in */}
      <div className="flex min-h-full flex-col bg-[#f8fbff]/60 px-4 pt-4 pb-6 sm:px-8 lg:pt-0">
        <div className="mx-auto w-full max-w-md flex-1">
          {/* on laptops this block fills the first screen, centred */}
          <section className="lg:flex lg:min-h-dvh lg:flex-col lg:justify-center lg:py-10">
            <h2 className="text-xl font-bold text-navy">Try a demo account</h2>
            <p className="mb-4 text-sm text-slate-500">One tap logs you straight in — no password needed.</p>

            <ul className="space-y-2">
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.email}>
                  <button
                    type="button"
                    onClick={() => demoLogin(a.email)}
                    disabled={busy !== null}
                    className="flex min-h-16 w-full items-center gap-3 rounded-[22px] bg-white/55 p-3 text-left shadow-glass inset-shadow-glass ring-1 ring-sky-200/70 backdrop-blur-xl backdrop-saturate-150 transition supports-[not(backdrop-filter:blur(1px))]:bg-white/95 hover:bg-white/80 active:scale-[.99] disabled:opacity-70"
                  >
                    <span className="bg-brand-gradient grid size-11 shrink-0 place-items-center rounded-full font-bold text-on-brand shadow-brand">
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
          </section>

          <div className="my-6 flex items-center gap-3 text-xs font-semibold tracking-wide text-slate-500 uppercase lg:mt-0">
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
              <span className="font-semibold text-emerald-800">Demo data restored ✓</span>
            ) : (
              <button onClick={reset} disabled={busy !== null} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 font-semibold hover:bg-white/70">
                <Icon name="refresh" className="size-4" /> Reset demo data
              </button>
            )}
          </div>
        </div>
        <p className="pt-8 text-center text-xs text-slate-500">Prototype · demo data only · no real payments</p>
      </div>
    </div>
  )
}
