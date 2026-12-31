import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useActiveContext, useSession } from '../session/SessionContext'
import { setup } from '../api'
import { SERVER } from '../api/mode'
import type { AppContextOption } from '../types/api'
import { Icon, type IconName } from './icons'
import { PasswordForm } from './PasswordForm'
import { PhoneMenu } from './PhoneMenu'
import { Sheet, Spinner, cx } from './ui'
import { LiquidLogo } from '../brand/LiquidLogo'
import { useLiquidGlass } from '../brand/liquidGlass'
import { lightTap } from '../lib/haptics'
import { TabLens, bendTabBar } from './tabBarMotion'
import { MovingGradient } from '../brand/MovingGradient'
import { AccentContext, ModeToggle, SideContext, useMode, useSide, type Accent } from './theme'

/**
 * A liquid-glass lens that slides (with a little overshoot) to whichever link in `container`
 * is the current page in the sidebar. (The tab bar has its own: TabLens.)
 */
function NavLens({ container, pathname }: { container: RefObject<HTMLElement | null>; pathname: string }) {
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const lens = useLiquidGlass<HTMLSpanElement>({ strength: 9, blur: 1, saturate: 1.8 })
  const measure = useCallback(() => {
    const el = container.current?.querySelector<HTMLElement>('[aria-current="page"]')
    setBox(el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null)
  }, [container])
  useLayoutEffect(measure, [measure, pathname])
  useEffect(() => {
    if (!container.current || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(container.current)
    return () => ro.disconnect()
  }, [container, measure])
  return (
    <span
      ref={lens}
      aria-hidden="true"
      className="glass-sky nav-lens pointer-events-none absolute top-0 left-0 rounded-[20px]"
      style={{
        opacity: box ? 1 : 0,
        width: box?.w ?? 0,
        height: box?.h ?? 0,
        transform: `translate(${box?.x ?? 0}px, ${box?.y ?? 0}px)`,
      }}
    />
  )
}

/** Glass cards catch a soft light where the pointer is (laptop). */
function followPointer(e: ReactPointerEvent) {
  if (e.pointerType !== 'mouse') return
  const card = (e.target as Element).closest?.<HTMLElement>('.surface, .tile, .glass-hero')
  if (!card) return
  const r = card.getBoundingClientRect()
  card.style.setProperty('--mx', `${e.clientX - r.left}px`)
  card.style.setProperty('--my', `${e.clientY - r.top}px`)
}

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
        ...(SERVER ? [item('organisations', 'Organisations', 'building', false), item('people', 'People', 'users', false)] : []),
      ]
  }
}

function initials(name?: string): string {
  return (name ?? '').split(' ').map((p) => p[0]).join('').slice(0, 2)
}

/** "/employee/home" -> "/employee" */
export function basePath(ctx: AppContextOption): string {
  return ctx.dashboardRoute.replace(/\/home$/, '')
}

function sideFor(ctx: AppContextOption | null): 'day' | 'dusk' {
  return ctx?.orgType === 'tuition_centre' ? 'dusk' : 'day'
}

function accentFor(ctx: AppContextOption): Accent {
  if (ctx.roleCode === 'platform_admin' || ctx.roleCode === 'centre_admin') return 'orange'
  return ctx.orgType === 'tuition_centre' ? 'purple' : 'blue'
}

function contextIcon(ctx: AppContextOption): IconName {
  if (ctx.roleCode === 'platform_admin') return 'shield'
  return ctx.orgType === 'tuition_centre' ? 'school' : 'building'
}

export function Logo({ className, accent }: { className?: string; accent?: Accent }) {
  return (
    <div className={cx('leading-none', className)}>
      {/* the mark is the first letter: it reads D + "eskDusk", sitting on the same bottom line */}
      <div className="flex items-end gap-[3px]">
        <LiquidLogo size={34} tint={accent} className="translate-y-[3px]" />
        <span className="wordmark-rest font-display text-[1.35rem] text-slate-900">
          <span className="sr-only">DeskDusk</span>
          <span aria-hidden="true">eskDusk</span>
        </span>
      </div>
      <div className="mt-1.5 text-[11px] text-slate-500">Desks by day. Classes by dusk.</div>
    </div>
  )
}

/**
 * The open phone menu is an entry in the browser history, so Back closes it before it leaves the page.
 * (The Android app's Back button asks PhoneMenu directly, see MainActivity.java.)
 */
function usePhoneMenu(state: unknown) {
  const navigate = useNavigate()
  const open = (state as { menu?: boolean } | null)?.menu === true
  const closing = useRef(false)
  const next = useRef<(() => void) | null>(null)
  useEffect(() => {
    closing.current = false
    if (open) return
    const run = next.current
    next.current = null
    run?.()
  }, [open])
  const openMenu = useCallback(() => {
    if (!open) navigate({}, { state: { menu: true } })
  }, [navigate, open])
  const closeMenu = useCallback(() => {
    // going back takes a moment: a second tap must not leave the page too
    if (!open || closing.current) return
    closing.current = true
    navigate(-1)
  }, [navigate, open])
  /** Runs `then` once the menu has closed, so a sheet doesn't fight it over the scroll lock. */
  const closeMenuThen = useCallback((then: () => void) => {
    next.current = then
    closeMenu()
  }, [closeMenu])
  return { open, openMenu, closeMenu, closeMenuThen }
}

export function AppShell() {
  const ctx = useActiveContext()
  const { me, logout } = useSession()
  const [accountOpen, setAccountOpen] = useState(false)
  const nav = navFor(ctx)
  const tabs = nav.filter((i) => i.mobile !== false).slice(0, 5)
  const navigate = useNavigate()
  const { pathname, state } = useLocation()
  const { open: menuOpen, openMenu, closeMenu, closeMenuThen } = usePhoneMenu(state)
  const menuButton = useRef<HTMLButtonElement>(null)
  // light / dark: follows the account until the user flips the switch (top right)
  const [side, toggleMode] = useMode(sideFor(ctx))
  const accent = accentFor(ctx)
  const headerGlass = useLiquidGlass<HTMLElement>({ strength: 8 })
  const tabGlass = useLiquidGlass<HTMLElement>({ strength: 12 })
  const sideGlass = useLiquidGlass<HTMLElement>({ strength: 16, blur: 6 })
  const tabRow = useRef<HTMLDivElement>(null)
  const sideNav = useRef<HTMLElement>(null)

  // Sheets are portalled to <body>; give them the same day/dusk colours.
  useEffect(() => {
    document.body.dataset.side = side
    document.body.dataset.accent = accent
    document.body.classList.add('sky-theme')
    return () => {
      delete document.body.dataset.side
      delete document.body.dataset.accent
      document.body.classList.remove('sky-theme')
    }
  }, [side, accent])

  // A new page starts at the top, not at the scroll position of the previous one.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])

  const doLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <SideContext.Provider value={side}>
    <AccentContext.Provider value={accent}>
    <div data-side={side} data-accent={accent} inert={menuOpen} className="sky-theme relative isolate min-h-dvh" onPointerMove={followPointer}>
      {/* laptop: the light / dark switch sits at the top right of the page */}
      <div className="fixed top-4 right-5 z-30 hidden lg:block">
        <ModeToggle side={side} onToggle={toggleMode} />
      </div>
      {/* the moving sky behind every page; a light wash by day keeps white text readable */}
      <div className="fixed inset-0 -z-10">
        <MovingGradient side={side} accent={accent} calm pearl />
        <div aria-hidden="true" className={cx('absolute inset-0 transition-colors duration-[1400ms]', side === 'day' ? 'bg-[#f7f6f6]/[.3]' : 'bg-black/15')} />
        {/* by day a thin neutral veil: enough sky shows through for every glass card to read as glass */}
      </div>

      {/* Laptop sidebar: a floating liquid-glass panel */}
      <aside ref={sideGlass} data-side="dusk" data-accent={accent} className="sky-theme side-dark glass-strong glass-side fixed inset-y-3 left-3 z-30 hidden w-[17.25rem] isolate flex-col rounded-[28px] lg:flex">
        {/* the account's colour, drifting slowly (user, 2026-12-31) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
          <div className="side-drift" />
        </div>
        <div className="p-5">
          <Logo accent={accent} />
        </div>
        <div className="px-4">
          <ContextButton ctx={ctx} onClick={() => setAccountOpen(true)} canSwitch={(me?.contexts.length ?? 0) > 1} />
        </div>
        <nav ref={sideNav} className="relative mt-5 min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-2">
          <NavLens container={sideNav} pathname={pathname} />
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cx(
                  'relative flex min-h-11 items-center gap-3 rounded-[20px] px-3.5 text-[15px] transition',
                  // every option is its own small pane of glass; the sliding lens marks the current one
                  isActive ? 'font-semibold text-brand-700' : 'glass-item text-slate-600 hover:text-slate-900',
                )
              }
            >
              <Icon name={item.icon} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4">
          <div className="glass-item mb-2 flex items-center gap-2.5 rounded-[18px] p-2 text-sm">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/15 text-xs font-semibold text-slate-700 ring-1 ring-white/50">{initials(me?.user.fullName)}</span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{me?.user.fullName}</span>
              <span className="block truncate text-xs text-slate-500">{me?.user.email}</span>
            </span>
          </div>
          <button onClick={doLogout} className="glass-item flex min-h-10 w-full items-center gap-2 rounded-[16px] px-3 text-sm font-medium text-slate-600 hover:text-slate-900">
            <Icon name="logout" className="size-4" /> Log out
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <header ref={headerGlass} className="glass-strong sticky top-0 z-30 rounded-none border-x-0 border-t-0 lg:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5" style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}>
          <div className="flex shrink-0 items-center gap-1.5">
            <button ref={menuButton} onClick={openMenu} aria-label="Menu" aria-haspopup="dialog" aria-expanded={menuOpen} className="-ml-2 grid size-11 place-items-center rounded-full text-slate-700 active:scale-95">
              <Icon name="menu" />
            </button>
            <LiquidLogo size={36} tint={accent} label="DeskDusk" />
          </div>
          <div className="flex min-w-0 items-center justify-end gap-2">
            <ModeToggle side={side} onToggle={toggleMode} />
            <ContextButton ctx={ctx} onClick={() => setAccountOpen(true)} canSwitch={(me?.contexts.length ?? 0) > 1} compact />
          </div>
        </div>
      </header>

      <main className="lg:pl-[18.75rem]">
        <div className="mx-auto max-w-3xl px-4 pt-5 pb-36 sm:px-6 lg:pt-10 lg:pb-12">
          {/* keyed by page, so each page eases in once when you arrive */}
          <div key={pathname} className="page-enter">
            <Outlet />
          </div>
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      {tabs.length > 1 && (
        <nav
          ref={tabGlass}
          onPointerDown={bendTabBar}
          className="glass-strong fixed inset-x-3 z-30 mx-auto max-w-lg rounded-[26px] p-1.5 lg:hidden"
          style={{ bottom: 'calc(env(safe-area-inset-bottom) + 0.75rem)' }}
        >
          <div ref={tabRow} className="relative grid gap-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
            <TabLens container={tabRow} pathname={pathname} />
            {tabs.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={lightTap}
                className={({ isActive }) =>
                  cx(
                    // before: the whole cell takes the tap, also its corners and the gaps between tabs
                    'relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-[20px] text-[11px] font-semibold transition-colors before:absolute before:-inset-x-0.5 before:-inset-y-1.5',
                    isActive ? 'text-brand-700' : 'text-slate-500',
                  )
                }
              >
                <Icon name={item.icon} className="size-[22px]" />
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      {/* Phones and tablets: every page of this role, not only the ones that fit in the tab bar */}
      <PhoneMenu open={menuOpen} onClose={closeMenu} accent={accent} opener={menuButton}>
        <div className="p-5" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 1.25rem)' }}>
          <Logo accent={accent} />
        </div>
        <div className="px-4">
          <ContextButton ctx={ctx} onClick={() => closeMenuThen(() => setAccountOpen(true))} canSwitch={(me?.contexts.length ?? 0) > 1} />
        </div>
        <nav aria-label="All pages" className="mt-5 flex-1 space-y-1.5 px-3 pb-2">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              replace // takes the place of the open menu in the history, so Back returns to the page before
              onClick={(e) => {
                if (item.to !== pathname) return
                e.preventDefault()
                closeMenu()
              }}
              className={({ isActive }) =>
                cx('glass-item flex min-h-12 items-center gap-3 rounded-[20px] px-3.5 text-[15px]', isActive ? 'menu-current font-semibold text-brand-700' : 'text-slate-600')
              }
            >
              <Icon name={item.icon} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}>
          <div className="mb-2 px-2 text-sm">
            <span className="block truncate font-semibold">{me?.user.fullName}</span>
            <span className="block truncate text-xs text-slate-500">{me?.user.email}</span>
          </div>
          <button onClick={doLogout} className="glass-item flex min-h-12 w-full items-center gap-2 rounded-[16px] px-3 text-sm font-medium text-slate-600">
            <Icon name="logout" className="size-4" /> Log out
          </button>
        </div>
      </PhoneMenu>

      <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} onLogout={doLogout} />
    </div>
    </AccentContext.Provider>
    </SideContext.Provider>
  )
}

function ContextButton({ ctx, onClick, canSwitch, compact }: { ctx: AppContextOption; onClick: () => void; canSwitch: boolean; compact?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'glass-sky flex min-h-12 items-center gap-2.5 rounded-[18px] text-left active:scale-[.98]',
        compact ? 'max-w-[70%] px-3' : 'w-full px-3 py-2',
      )}
      aria-label={canSwitch ? 'Switch role, company or centre' : 'Account'}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-brand-600 text-white">
        <Icon name={contextIcon(ctx)} className="size-4.5" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-sm font-semibold">{ctx.orgName}</span>
        <span className="block truncate text-xs text-slate-500">{ctx.roleName}</span>
      </span>
      <Icon name={canSwitch ? 'swap' : 'chevronDown'} className="size-4 shrink-0 text-slate-400" />
    </button>
  )
}

/** Account sheet: the role / company / centre switcher + log out. */
function AccountSheet({ open, onClose, onLogout }: { open: boolean; onClose: () => void; onLogout: () => void }) {
  const { me, active } = useSession()
  const [password, setPassword] = useState<'closed' | 'open' | 'changed'>('closed')
  // useCallback: Sheet re-runs its effect when onClose changes
  const close = useCallback(() => {
    setPassword('closed')
    onClose()
  }, [onClose])
  if (!me) return null
  if (password === 'open') {
    return (
      <Sheet open={open} onClose={close} title="Change password">
        <PasswordForm
          askCurrent
          submitLabel="Change password"
          onSubmit={async (next, current) => {
            await setup.changePassword(current, next)
            setPassword('changed')
          }}
        />
      </Sheet>
    )
  }
  return (
    <Sheet open={open} onClose={close} title={me.contexts.length > 1 ? 'Switch role or place' : 'Account'}>
      <div className="surface-inset mb-4 rounded-lg p-3 text-sm">
        <div className="font-semibold">{me.user.fullName}</div>
        <div className="text-slate-500">{me.user.email}</div>
      </div>
      <ContextList contexts={me.contexts} activeKey={active?.key ?? null} onPicked={close} />
      {SERVER &&
        (password === 'changed' ? (
          <p role="status" className="mt-4 text-center text-sm font-semibold text-emerald-800">Password changed. Other devices are logged out.</p>
        ) : (
          <button onClick={() => setPassword('open')} className="tile mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
            <Icon name="lock" className="size-4" /> Change password
          </button>
        ))}
      <button onClick={onLogout} className="tile mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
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
  const side = useSide()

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
          <li key={c.key} data-side={side} data-accent={accentFor(c)} className="sky-theme bg-transparent">
            <button
              onClick={() => pick(c)}
              disabled={pending !== null}
              className={cx(
                'flex min-h-16 w-full items-center gap-3 rounded-lg p-3 text-left ring-1 transition',
                isActive ? 'bg-[var(--surface)] ring-2 ring-brand-600' : 'tile ring-slate-200 hover:ring-slate-300',
              )}
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-md bg-brand-600 text-white">
                <Icon name={contextIcon(c)} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{c.orgName}</span>
                <span className="block text-sm text-slate-500">
                  {c.roleName}
                  {c.orgType && ` · ${c.orgType === 'company' ? 'Company' : 'Tuition centre'}`}
                </span>
              </span>
              {pending === c.key ? (
                <Spinner className="size-5 text-brand-700" />
              ) : isActive ? (
                <Icon name="check" className="size-5 text-brand-700" />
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
