import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, useNavigate } from 'react-router'
import { auth } from '../api'
import { SERVER } from '../api/mode'
import { LiquidLogo } from '../brand/LiquidLogo'
import { MovingGradient } from '../brand/MovingGradient'
import { useLiquidGlass } from '../brand/liquidGlass'
import { Button, ErrorBanner, Field, FullScreenLoader, Spinner, cx, inputClass } from '../components/ui'
import { useSession } from '../session/SessionContext'
import type { Me } from '../types/api'

/** The login sky goes from day to dusk and back, so the name explains itself. Still if reduced motion is on. */
function useSkyCycle(ms = 7000) {
  const [sky, setSky] = useState<'day' | 'dusk'>('day')
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setInterval(() => setSky((s) => (s === 'day' ? 'dusk' : 'day')), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return sky
}

export default function LoginPage() {
  const { status, me, active, login, loginAsDemo } = useSession()
  const sky = useSkyCycle()
  const card = useLiquidGlass<HTMLDivElement>({ strength: 26, blur: 3, saturate: 1.9 })
  const list = useLiquidGlass<HTMLUListElement>({ strength: 16, blur: 2, saturate: 2 })
  const navigate = useNavigate()
  // none on a server without demo data
  const demo = useQuery({ queryKey: ['demo-accounts'], queryFn: auth.listDemoAccounts, staleTime: Infinity })
  const hasDemo = !!demo.data?.length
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
    try {
      await auth.resetDemoData()
      setResetDone(true)
    } catch (err) {
      setDemoError(err)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div data-side="day" className="relative isolate min-h-dvh lg:grid lg:grid-cols-[1.1fr_1fr]">
      {/* the moving sky fills the screen; the sign-in card is liquid glass floating on it */}
      <div className="fixed inset-0 -z-10">
        <MovingGradient side={sky} />
      </div>
      {/* Left: the name and tagline */}
      <section className="relative flex min-h-[22rem] flex-col justify-between px-6 pt-7 pb-9 text-white sm:px-10 lg:sticky lg:top-0 lg:h-dvh lg:p-14">
        {/* the mark is the first letter: it reads D + "eskDusk" */}
        <div className="relative flex items-end gap-[3px]">
          <LiquidLogo size={38} tint={sky === 'day' ? 'blue' : 'purple'} className="translate-y-[3px]" />
          <span className="wordmark-rest font-display text-[1.6rem]">
            <span className="sr-only">DeskDusk</span>
            <span aria-hidden="true">eskDusk</span>
          </span>
        </div>
        <div className="relative mt-16">
          <h1 className="font-display text-[3.2rem] leading-[0.94] sm:text-[4.5rem] lg:text-[5.25rem]">
            Desks by day.
            <br />
            Classes by dusk.
          </h1>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-white/80">
            One shared space in Singapore. Companies book rooms and seats in the daytime; tuition centres teach there in the evening.
          </p>
        </div>
        <p className="relative mt-10 text-xs text-white/70">{hasDemo && 'A prototype with demo data. No real payments are taken.'}</p>
      </section>

      {/* Right: sign in */}
      <section className="px-3 pb-6 sm:px-10 lg:flex lg:items-center lg:py-14">
        <div
          ref={card}
          className="glass-strong on-sky mx-auto w-full max-w-md rounded-[28px] px-4 py-6 sm:p-8"
          style={{ '--glass-bg': 'rgb(15 35 90 / 0.16)', '--glass-edge': 'rgb(255 255 255 / 0.55)' } as CSSProperties}
        >
          <h2 className="font-display text-[2rem] leading-none">Sign in</h2>
          <p className="mt-2 mb-7 text-[15px] text-slate-500">
            {hasDemo ? 'Pick a demo account below. No password needed.' : demo.isPending ? 'Connecting…' : 'Use the email and password for your DeskDusk account.'}
          </p>

          {demo.isPending && <Spinner className="mb-7 size-6 text-slate-400" />}
          {hasDemo && <h3 className="mb-2 font-semibold">Demo accounts</h3>}
          <ul ref={list} className={cx('glass-pane divide-y divide-white/50 overflow-hidden rounded-2xl', !hasDemo && 'hidden')}>
            {demo.data?.map((a) => (
              <li key={a.email}>
                <button
                  type="button"
                  onClick={() => demoLogin(a.email)}
                  disabled={busy !== null}
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/10 disabled:opacity-70"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15 text-[13px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/.6),inset_0_0_0_1px_rgb(255_255_255/.35)]">
                    {a.fullName.split(' ').map((p) => p[0]).join('')}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold">{a.fullName}</span>
                      <span className="text-sm text-slate-500">{a.label}</span>
                    </span>
                    <span className="block truncate text-sm text-slate-500">{a.description}</span>
                  </span>
                  {busy === a.email && <Spinner className="size-5 text-slate-400" />}
                </button>
              </li>
            ))}
          </ul>
          {demoError ?? demo.error ? <div className="mt-3"><ErrorBanner error={demoError ?? demo.error} /></div> : null}
          {demo.isError && (
            <Button className="mt-3 mb-6 w-full" loading={demo.isFetching} onClick={() => demo.refetch()}>
              Try again
            </Button>
          )}

          {hasDemo && <h3 className="mt-9 mb-3 font-semibold">Or sign in with email</h3>}
          <form onSubmit={onSubmit} className="space-y-3">
            <Field label="Email">
              <input className={cx(inputClass, 'glass-pane')} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={hasDemo ? 'ali@acme.test' : 'you@company.com'} required />
            </Field>
            <Field label="Password" hint={SERVER ? undefined : 'Demo accounts accept any password.'}>
              <input className={cx(inputClass, 'glass-pane')} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <ErrorBanner error={error} />
            <Button type="submit" className="w-full" loading={busy === 'form'}>
              Log in
            </Button>
          </form>

          {SERVER && <p className="mt-6 text-sm text-slate-500">Forgot your password? Ask DeskDusk for a new link.</p>}
          <div className={cx('mt-6 text-sm text-slate-500', !hasDemo && 'hidden')}>
            {resetDone ? (
              <span className="font-semibold text-emerald-800">Demo data restored.</span>
            ) : (
              <button onClick={reset} disabled={busy !== null} className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-2 -ml-2 font-medium underline decoration-slate-300 underline-offset-4 hover:text-slate-900">
                Reset demo data
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
