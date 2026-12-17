import { useEffect, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { motion, useMotionValue, useReducedMotion } from 'motion/react'
import { Navigate, useNavigate } from 'react-router'
import { auth } from '../api'
import { DEMO_ACCOUNTS } from '../api/auth'
import { Icon } from '../components/icons'
import { Button, ErrorBanner, Field, FullScreenLoader, Spinner, inputClass } from '../components/ui'
import { riseIn, stagger } from '../components/motion'
import { useSession } from '../session/SessionContext'
import type { Me } from '../types/api'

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
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-2">
      <Hero />

      {/* Sign in */}
      <div className="flex flex-col px-5 pt-8 pb-6 sm:px-10 lg:min-h-dvh lg:px-16 lg:pt-10">
        <motion.div variants={stagger} initial="hidden" animate="show" className="flex flex-1 flex-col">
          <motion.div variants={riseIn} className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="size-8 rounded-lg" />
            <span className="text-lg font-semibold tracking-tight text-navy">DeskDusk</span>
          </motion.div>

          <div className="flex flex-1 flex-col justify-center py-10">
            <div className="mx-auto w-full max-w-md">
              <motion.h2 variants={riseIn} className="text-xl font-semibold tracking-tight text-navy">
                Try a demo account
              </motion.h2>
              <motion.p variants={riseIn} className="mt-1 mb-5 text-sm text-slate-600">
                One tap logs you straight in — no password needed.
              </motion.p>

              <motion.ul variants={stagger} className="space-y-2">
                {DEMO_ACCOUNTS.map((a) => (
                  <motion.li key={a.email} variants={riseIn} data-side={sideOf(a.label)}>
                    <AccountRow account={a} busy={busy} onPick={() => demoLogin(a.email)} />
                  </motion.li>
                ))}
              </motion.ul>
              {demoError ? <div className="mt-3"><ErrorBanner error={demoError} /></div> : null}

              <motion.div variants={riseIn}>
                <div className="my-8 flex items-center gap-3 text-xs font-medium text-slate-500">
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
                  <Button type="submit" variant="cta" className="w-full" loading={busy === 'form'}>
                    Log in
                  </Button>
                </form>

                <div className="mt-6 text-center text-sm text-slate-600">
                  {resetDone ? (
                    <span className="font-medium text-emerald-800">Demo data restored ✓</span>
                  ) : (
                    <button onClick={reset} disabled={busy !== null} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 font-medium hover:bg-slate-100">
                      <Icon name="refresh" className="size-4" /> Reset demo data
                    </button>
                  )}
                </div>
              </motion.div>
            </div>
          </div>
        </motion.div>

        <p className="text-right text-xs text-slate-500">Prototype · demo data only</p>
      </div>
    </div>
  )
}

/** Avatar and glow colours: company people are day, tuition people dusk, the platform admin both. */
const sideOf = (label: string) => (label === 'Platform admin' ? 'admin' : label === 'Employee' || label === 'Manager' ? 'day' : 'dusk')

type Phase = 'day' | 'dusk'

/** The photo side: day and dusk photos crossfade every ~6s under a violet tint, with a slow Ken Burns zoom. */
function Hero() {
  const reduce = useReducedMotion()
  const [phase, setPhase] = useState<Phase>('day')
  useEffect(() => {
    if (reduce) return
    const id = window.setInterval(() => setPhase((p) => (p === 'day' ? 'dusk' : 'day')), 6000)
    return () => window.clearInterval(id)
  }, [reduce])
  const dusk = phase === 'dusk'
  // the card's text colour flips halfway through the glass crossfade, so it always sits on the glass it suits
  const [textDusk, setTextDusk] = useState(false)
  useEffect(() => {
    if (reduce) return setTextDusk(dusk)
    const id = window.setTimeout(() => setTextDusk(dusk), 400)
    return () => window.clearTimeout(id)
  }, [dusk, reduce])

  return (
    <div className="relative h-72 overflow-hidden bg-navy sm:h-96 lg:sticky lg:top-0 lg:h-dvh">
      <motion.div
        className="absolute inset-0"
        animate={reduce ? undefined : { scale: [1, 1.1] }}
        transition={{ duration: 24, ease: 'linear', repeat: Infinity, repeatType: 'reverse' }}
      >
        <img src="/hero-day-1400.jpg" alt="" className="absolute inset-0 size-full object-cover" />
        <motion.img
          src="/hero-dusk-1400.jpg"
          alt=""
          className="absolute inset-0 size-full object-cover"
          initial={false}
          animate={{ opacity: dusk ? 1 : 0 }}
          transition={{ duration: 1.8, ease: 'easeInOut' }}
        />
      </motion.div>
      {/* sunrise-warm tint on the day photo, evening-purple tint on the dusk photo (they crossfade with it) */}
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(160deg,#ff9a62_0%,#ff6b6b_55%,#f25c9a_100%)] mix-blend-multiply"
        initial={false}
        animate={{ opacity: dusk ? 0 : 0.32 }}
        transition={{ duration: 1.8, ease: 'easeInOut' }}
      />
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(160deg,#c026d3_0%,#7c3aed_55%,#4338ca_100%)] mix-blend-multiply"
        initial={false}
        animate={{ opacity: dusk ? 0.55 : 0 }}
        transition={{ duration: 1.8, ease: 'easeInOut' }}
      />
      <span className="sr-only">Inside the space: shared desks by day, the same room at dusk</span>

      <div className="absolute inset-x-4 bottom-4 max-w-md liquid-glass rounded-[18px] p-5 sm:inset-x-6 sm:bottom-6 lg:inset-x-10 lg:bottom-10 lg:p-7">
        {/* two glass layers crossfade with the photo: white glass by day, greyish glass at dusk */}
        <motion.div aria-hidden="true" className="glass-layer-day absolute inset-0 -z-10 rounded-[inherit]" initial={false} animate={{ opacity: dusk ? 0 : 1 }} transition={{ duration: 0.8, ease: 'easeInOut' }} />
        <motion.div aria-hidden="true" className="glass-layer-dusk absolute inset-0 -z-10 rounded-[inherit]" initial={false} animate={{ opacity: dusk ? 1 : 0 }} transition={{ duration: 0.8, ease: 'easeInOut' }} />
        <h1 className={`${textDusk ? 'text-white' : 'text-navy'} text-2xl leading-tight font-semibold tracking-tight sm:text-3xl lg:text-[2.25rem]`}>
          <HeadlineLine on={!dusk} side="day">Desks by day.</HeadlineLine>
          <br />
          <HeadlineLine on={dusk} side="dusk">Classes by dusk.</HeadlineLine>
        </h1>
        <p className={`mt-3 text-sm leading-relaxed lg:text-base ${textDusk ? 'text-white' : 'text-slate-700'}`}>
          One shared space in Singapore: companies work here in the daytime, tuition centres teach in the evening.
        </p>
      </div>
    </div>
  )
}

/** The filled rectangle behind the active line (its text turns white: >= 4.6:1 on every stop). */
const FRAME = {
  day: 'bg-[linear-gradient(100deg,#c2540f_0%,#c8414f_50%,#c92e76_100%)] shadow-[0_8px_20px_-8px_rgb(255_107_107/.6)]',
  dusk: 'bg-[linear-gradient(100deg,#c026d3_0%,#7c3aed_50%,#4338ca_100%)] shadow-[0_8px_20px_-8px_rgb(124_58_237/.55)]',
} as const

/** One headline line in its own gradient; a rectangle glides to whichever line matches the photo. */
function HeadlineLine({ on, side, children }: { on: boolean; side: 'day' | 'dusk'; children: string }) {
  return (
    <span className="relative -mx-2.5 inline-block rounded-xl px-2.5 py-0.5">
      {on && (
        <motion.span
          layoutId="headline-frame"
          aria-hidden="true"
          className={`absolute inset-0 rounded-xl ${FRAME[side]}`}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        />
      )}
      <span className={on ? 'relative text-white' : 'relative'}>{children}</span>
    </span>
  )
}

/** A demo account row: lifts on hover, a soft purple spotlight follows the cursor, presses down on tap. */
function AccountRow({ account: a, busy, onPick }: { account: (typeof DEMO_ACCOUNTS)[number]; busy: string | null; onPick: () => void }) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    x.set(e.clientX - r.left)
    y.set(e.clientY - r.top)
  }
  return (
    <motion.button
      type="button"
      onClick={onPick}
      onPointerMove={move}
      disabled={busy !== null}
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileTap="tap"
      variants={{ rest: { y: 0, scale: 1 }, hover: { y: -2, scale: 1 }, tap: { y: 0, scale: 0.98 } }}
      transition={{ type: 'spring', stiffness: 500, damping: 32 }}
      className="relative flex min-h-16 w-full items-center gap-3 overflow-hidden rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-glass hover:border-brand-200 hover:shadow-accent disabled:opacity-70"
    >
      {/* spotlight: a fixed soft glow that only moves (transform) and fades (opacity) */}
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 size-56 rounded-full bg-[radial-gradient(circle,var(--spotlight)_0%,transparent_70%)]"
        style={{ x, y, translateX: '-50%', translateY: '-50%' }}
        variants={{ rest: { opacity: 0 }, hover: { opacity: 1 }, tap: { opacity: 1 } }}
        transition={{ duration: 0.25 }}
      />
      <motion.span
        className="relative grid size-10 shrink-0 place-items-center rounded-full bg-brand-fill text-sm font-semibold text-white"
        variants={{ rest: { y: 0, scale: 1 }, hover: { y: -3, scale: 1.08 }, tap: { y: 0, scale: 0.95 } }}
        transition={{ type: 'spring', stiffness: 600, damping: 12 }}
      >
        {a.fullName.split(' ').map((p) => p[0]).join('')}
      </motion.span>
      <span className="relative min-w-0 flex-1">
        <span className="block font-medium text-navy">{a.fullName}</span>
        <span className="block text-sm text-slate-500">
          {a.label} · {a.description}
        </span>
      </span>
      {busy === a.email ? <Spinner className="relative size-5 text-slate-400" /> : <Icon name="chevronRight" className="relative size-5 text-slate-400" />}
    </motion.button>
  )
}
