import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useActiveContext, useSession } from '../session/SessionContext'
import type { AppContextOption } from '../types/api'
import { Icon, type IconName } from './icons'
import { Sheet, Spinner, cx } from './ui'

interface NavItem {
  to: string
  label: string
  icon: IconName
  /** false = sidebar only (laptop); the mobile tab bar holds at most 5 items */
  mobile?: boolean
}

function navFor(ctx: AppContextOption): NavItem[] {
  const b = basePath(ctx)
  const item = (path: string, label: string, icon: IconName, mobile = true): NavItem => ({ to: `${b}/${path}`, label, icon, mobile })
  switch (ctx.roleCode) {
    case 'employee':
      return [item('home', 'Home', 'home'), item('book', 'Book', 'calendarPlus'), item('bookings', 'Bookings', 'list'), item('pantry', 'Pantry', 'coffee'), item('wallet', 'Wallet', 'wallet')]
    case 'manager':
      return [
        item('home', 'Home', 'home'),
        item('book', 'Book', 'calendarPlus'),
        item('bookings', 'Bookings', 'list'),
        item('team', 'Team', 'users'),
        item('wallet', 'Wallet', 'wallet'),
        item('pantry', 'Pantry', 'coffee', false),
        item('company', 'Company wallet', 'building', false),
      ]
    case 'teacher':
      return [
        item('home', 'Home', 'home'),
        item('classes', 'Classes', 'book'),
        item('book', 'Book room', 'calendarPlus'),
        item('income', 'Income', 'cash'),
        item('wallet', 'Wallet', 'wallet'),
        item('bookings', 'Room bookings', 'list', false),
      ]
    case 'student':
      return [item('home', 'Timetable', 'calendar'), item('classes', 'My classes', 'book')]
    case 'centre_admin':
      return [item('home', 'Overview', 'home'), item('teachers', 'Teachers', 'user'), item('classes', 'Classes', 'book'), item('students', 'Students', 'users')]
    case 'platform_admin':
      return [
        item('home', 'Home', 'home'),
        item('calendar', 'Calendar', 'calendar'),
        item('refunds', 'Refunds', 'refresh'),
        item('revenue', 'Revenue share', 'chart'),
        item('settlements', 'Settlements', 'receipt'),
        item('rooms', 'Rooms & rates', 'grid', false),
        item('pantry', 'Pantry stock', 'box', false),
        item('topups', 'Top-ups', 'card', false),
      ]
  }
}

/** "/employee/home" -> "/employee" */
export function basePath(ctx: AppContextOption): string {
  return ctx.dashboardRoute.replace(/\/home$/, '')
}

export function sideFor(ctx: AppContextOption | null): 'day' | 'dusk' {
  return ctx?.orgType === 'tuition_centre' ? 'dusk' : 'day'
}

export function contextIcon(ctx: AppContextOption): IconName {
  if (ctx.roleCode === 'platform_admin') return 'shield'
  return ctx.orgType === 'tuition_centre' ? 'school' : 'building'
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cx('flex items-center gap-2.5', className)}>
      <img src="/favicon.svg" alt="" className="size-10 rounded-[14px] shadow-brand ring-1 ring-sky-200/70" />
      <div className="leading-tight">
        <div className="text-lg font-extrabold tracking-tight">DeskDusk</div>
        <div className="text-[11px] font-medium text-slate-500">Desks by day. Classes by dusk.</div>
      </div>
    </div>
  )
}

export function AppShell() {
  const ctx = useActiveContext()
  const { me, logout } = useSession()
  const [accountOpen, setAccountOpen] = useState(false)
  const nav = navFor(ctx)
  const tabs = nav.filter((i) => i.mobile !== false).slice(0, 5)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  // A new page starts at the top, not at the scroll position of the previous one.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])

  const doLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div data-side={sideFor(ctx)} className="app-shell min-h-dvh">
      {/* Laptop sidebar */}
      <aside className="glass-chrome fixed inset-y-3 left-3 z-30 hidden w-72 flex-col overflow-hidden rounded-[28px] shadow-glass inset-shadow-glass ring-1 ring-sky-200/70 lg:flex">

        <div className="p-5">
          <Logo />
        </div>
        <div className="px-4">
          <ContextButton ctx={ctx} onClick={() => setAccountOpen(true)} canSwitch={(me?.contexts.length ?? 0) > 1} />
        </div>
        <nav className="mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-2">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cx(
                  'relative flex min-h-12 items-center gap-3 rounded-2xl px-3.5 font-semibold transition active:scale-[.98]',
                  isActive ? 'bg-brand-gradient text-on-brand shadow-brand inset-shadow-gloss before:absolute before:inset-y-3 before:left-1 before:w-1 before:rounded-full before:bg-accent' : 'text-slate-600 hover:bg-white/70 hover:text-slate-900',
                )
              }
            >
              <Icon name={item.icon} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="m-3 rounded-[22px] bg-white/55 p-3 ring-1 ring-sky-200/70">
          <div className="mb-2 truncate text-sm">
            <div className="font-semibold">{me?.user.fullName}</div>
            <div className="truncate text-slate-500">{me?.user.email}</div>
          </div>
          <button onClick={doLogout} className="flex min-h-11 w-full items-center gap-2 rounded-full px-3 text-sm font-semibold text-slate-600 hover:bg-white/80 active:bg-white/60">
            <Icon name="logout" className="size-4" /> Log out
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="glass-chrome sticky top-0 z-30 border-b border-white/70 shadow-[0_8px_24px_-18px_rgb(76_29_149/.45)] lg:hidden">

        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <img src="/favicon.svg" alt="DeskDusk" className="size-9 rounded-xl shadow-brand ring-1 ring-sky-200/70" />
          <ContextButton ctx={ctx} onClick={() => setAccountOpen(true)} canSwitch={(me?.contexts.length ?? 0) > 1} compact />
        </div>
      </header>

      <main className="lg:pl-[19.5rem]">
        <div className="mx-auto max-w-3xl px-4 pt-5 pb-32 sm:px-6 lg:pt-10 lg:pb-12">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      {tabs.length > 1 && (
        <nav className="glass-chrome fixed inset-x-3 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-30 rounded-[26px] p-1 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70 lg:hidden">
          <div className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
            {tabs.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cx('relative flex min-h-[3.75rem] flex-col items-center justify-start gap-0.5 rounded-[20px] px-0.5 pt-2 text-center text-[11px] leading-tight font-semibold transition active:scale-95', isActive ? 'bg-brand-gradient text-on-brand shadow-brand inset-shadow-gloss after:absolute after:bottom-1 after:size-1.5 after:rounded-full after:bg-accent' : 'text-slate-600')
                }
              >
                <Icon name={item.icon} className="size-6" />
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} onLogout={doLogout} />
    </div>
  )
}

function ContextButton({ ctx, onClick, canSwitch, compact }: { ctx: AppContextOption; onClick: () => void; canSwitch: boolean; compact?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex min-h-12 items-center gap-2.5 rounded-2xl bg-white/60 text-left ring-1 ring-sky-200/70 shadow-glass transition hover:bg-white/80 active:scale-[.98]',
        compact ? 'max-w-[70%] px-3' : 'w-full px-3 py-2',
      )}
      aria-label={canSwitch ? 'Switch role, company or centre' : 'Account'}
    >
      <span className="bg-brand-gradient grid size-8 shrink-0 place-items-center rounded-[10px] text-on-brand shadow-brand">
        <Icon name={contextIcon(ctx)} className="size-4.5" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-sm font-bold">{ctx.orgName}</span>
        <span className="block truncate text-xs text-slate-500">{ctx.roleName}</span>
      </span>
      <Icon name={canSwitch ? 'swap' : 'chevronDown'} className="size-4 shrink-0 text-slate-400" />
    </button>
  )
}

/** Account sheet: the role / company / centre switcher + log out. */
function AccountSheet({ open, onClose, onLogout }: { open: boolean; onClose: () => void; onLogout: () => void }) {
  const { me, active } = useSession()
  if (!me) return null
  return (
    <Sheet open={open} onClose={onClose} title={me.contexts.length > 1 ? 'Switch role or place' : 'Account'}>
      <div className="mb-4 rounded-2xl bg-white/70 p-3 text-sm ring-1 ring-sky-200/70">
        <div className="font-semibold">{me.user.fullName}</div>
        <div className="text-slate-500">{me.user.email}</div>
      </div>
      <ContextList contexts={me.contexts} activeKey={active?.key ?? null} onPicked={onClose} />
      <button onClick={onLogout} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white/70 font-semibold text-slate-700 ring-1 ring-sky-200/70 shadow-glass hover:bg-white/90 active:inset-shadow-pressed">
        <Icon name="logout" className="size-4" /> Log out
      </button>
    </Sheet>
  )
}

/** List of every role/company/centre the user can work as. Picking one switches and remembers it. */
export function ContextList({ contexts, activeKey, onPicked }: { contexts: AppContextOption[]; activeKey: string | null; onPicked?: () => void }) {
  const { switchTo } = useSession()
  const navigate = useNavigate()
  const [pending, setPending] = useState<string | null>(null)

  const pick = async (c: AppContextOption) => {
    if (c.key === activeKey) {
      onPicked?.()
      navigate(c.dashboardRoute)
      return
    }
    setPending(c.key)
    try {
      await switchTo(c.key)
      onPicked?.()
      navigate(c.dashboardRoute)
    } finally {
      setPending(null)
    }
  }

  return (
    <ul className="space-y-2">
      {contexts.map((c) => {
        const isActive = c.key === activeKey
        return (
          <li key={c.key} data-side={sideFor(c)}>
            <button
              onClick={() => pick(c)}
              disabled={pending !== null}
              className={cx(
                'flex min-h-16 w-full items-center gap-3 rounded-[22px] p-3 text-left ring-1 transition active:scale-[.99]',
                isActive ? 'bg-white/90 ring-2 ring-brand-500 shadow-glass' : 'bg-white/75 ring-sky-200/70 shadow-glass hover:bg-white/90',
              )}
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-on-brand shadow-brand">
                <Icon name={contextIcon(c)} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{c.orgName}</span>
                <span className="block text-sm text-slate-500">
                  {c.roleName}
                  {c.orgType && ` · ${c.orgType === 'company' ? 'Company' : 'Tuition centre'}`}
                </span>
              </span>
              {pending === c.key ? (
                <Spinner className="size-5 text-brand-600" />
              ) : isActive ? (
                <Icon name="check" className="size-5 text-brand-600" />
              ) : (
                <Icon name="chevronRight" className="size-5 text-slate-400" />
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
