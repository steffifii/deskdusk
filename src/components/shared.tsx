import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'
import { formatBps } from '../lib/money'
import { formatMonth } from '../lib/time'
import { useActiveContext, useSession } from '../session/SessionContext'
import type { RevenueMonthRow } from '../types/api'
import { Icon, type IconName } from './icons'
import { Money } from './Money'
import { Badge, cx } from './ui'
import { useLiquidGlass } from '../brand/liquidGlass'
import { MovingGradient } from '../brand/MovingGradient'
import { useAccent, useSide } from './theme'

function todayLabel(): string {
  return new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
}

export function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/** Page heading for every dashboard home: which org you're in + a greeting. */
export function Greeting({ children }: { children?: ReactNode }) {
  const { me } = useSession()
  const ctx = useActiveContext()
  return (
    <div>
      <p className="text-sm text-slate-500">
        <span data-testid="active-org" className="font-semibold text-slate-700">{ctx.orgName}</span>, {todayLabel()}
      </p>
      <h1 className="mt-1 font-display text-[2rem] leading-[1.08] sm:text-[2.4rem]">
        {greeting()}, {me?.user.fullName.split(' ')[0]}
      </h1>
      {children && <p className="mt-2 text-[15px] text-slate-500">{children}</p>}
    </div>
  )
}

/** The one big card on a page (wallet, next class): a thick liquid-glass lens over the moving sky. */
/** The account's vivid moving sky (with its scrims): coral by day for desks, the night sky by dark; the sun or moon sits in the open space below the menu (`tall`).
 *  Used behind the laptop sidebar. Absolutely positioned: put it in a relative, overflow-hidden box. */
export function AccountSky() {
  const day = useSide() === 'day'
  const accent = useAccent()
  return (
    <>
      <MovingGradient side={day && accent === 'warm' ? 'day' : 'dusk'} tall />
      {!day && <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-[#0e0626]/50 via-[#140a33]/15 to-transparent" />}
      {day && <div aria-hidden="true" className={cx('absolute inset-0 bg-gradient-to-b to-transparent', accent === 'warm' ? 'from-[#a8304a]/40 via-[#b83c50]/10' : 'from-[#1c0c45]/45 via-[#2a1460]/10')} />}
      {/* dark mode for desks: warm the glass so it still reads as day */}
      {!day && accent === 'warm' && <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-[#e0524f]/45 via-[#f08a3e]/15 to-transparent" />}
    </>
  )
}

/** Moving graphite for the wallet card: dark, with the account colour drifting through it. */
const GRAPHITE: Record<'warm' | 'cool', [string, string, string]> = {
  warm: ['#1b1a1f', '#3a2c30', '#8a4434'],
  cool: ['#1a1a22', '#2c2746', '#5a3fae'],
}

/** The wallet card: a dark moving gradient (graphite + the account colour; swapped with the sidebar, user 2026-12-26). */
export function HeroCard({ children, className }: { children: ReactNode; className?: string }) {
  const lens = useLiquidGlass<HTMLDivElement>({ strength: 24, blur: 2, saturate: 1.9 })
  const accent = useAccent()
  return (
    <div ref={lens} className={cx('glass-hero graphite relative isolate overflow-hidden rounded-[22px] p-5 text-white sm:p-6', className)}>
      <MovingGradient side="dusk" colors={GRAPHITE[accent]} bare />
      {/* keep the balance legible over the brightest drift */}
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-black/35 via-black/10 to-transparent" />
      <div className="relative">{children}</div>
    </div>
  )
}

/** A figure with its label: no icon box, just the number set large. `icon` is kept for callers but not drawn. */
export function StatTile({ label, value, to, tone = 'brand' }: { label: string; value: ReactNode; icon?: IconName; to?: string; tone?: 'brand' | 'amber' | 'green' }) {
  const toneClass = { brand: 'text-slate-900', amber: 'text-amber-800', green: 'text-emerald-800' }[tone]
  const body = (
    <>
      <span className={cx('block font-display text-[clamp(1.3rem,5.4vw,1.75rem)] leading-none tabular-nums', toneClass)}>{value}</span>
      <span className="mt-1.5 block text-sm text-slate-500">{label}</span>
    </>
  )
  const cls = 'block rounded-xl surface px-4 py-4'
  return to ? (
    <Link to={to} className={cx(cls, 'transition hover:bg-slate-50')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function QuickAction({ to, icon, title, text }: { to: string; icon: IconName; title: string; text: string }) {
  return (
    <Link to={to} className="group flex items-center gap-3 rounded-xl surface px-4 py-3.5 transition hover:bg-slate-50">
      <Icon name={icon} className="size-5 shrink-0 text-brand-700" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm leading-snug text-slate-500">{text}</span>
      </span>
    </Link>
  )
}

export function RevenueStatusBadge({ status }: { status: RevenueMonthRow['status'] }) {
  switch (status) {
    case 'open':
      return <Badge tone="brand">This month</Badge>
    case 'unsettled':
      return <Badge tone="amber">Not settled yet</Badge>
    case 'pending':
      return <Badge tone="amber">Owed</Badge>
    case 'invoiced':
      return <Badge tone="violet">Invoiced</Badge>
    case 'paid':
      return <Badge tone="green">Paid</Badge>
  }
}

/**
 * Revenue share by month. One block per month, one row per class.
 * `actions` lets the platform admin add buttons per row (mark invoiced / paid).
 */
export function RevenueTable({
  rows,
  showTeacher,
  showCentre,
  actions,
  monthAction,
}: {
  rows: RevenueMonthRow[]
  showTeacher?: boolean
  showCentre?: boolean
  actions?: (row: RevenueMonthRow) => ReactNode
  monthAction?: (month: string, rows: RevenueMonthRow[]) => ReactNode
}) {
  const months = [...new Set(rows.map((r) => r.month))]
  if (months.length === 0) return <p className="text-sm text-slate-500">No income reported yet.</p>
  return (
    <div className="space-y-4">
      {months.map((month) => {
        const list = rows.filter((r) => r.month === month)
        const gross = list.reduce((n, r) => n + r.grossIncomeCents, 0)
        const share = list.reduce((n, r) => n + r.shareAmountCents, 0)
        return (
          <section key={month} className="overflow-hidden rounded-xl surface ">
            <header className="flex flex-wrap items-center justify-between gap-2 bg-white/40 px-4 py-3">
              <div>
                <h3 className="font-bold">{formatMonth(month)}</h3>
                <p className="text-xs text-slate-500">
                  Income <Money cents={gross} /> · Share <Money cents={share} className="font-semibold text-slate-700" />
                </p>
              </div>
              {monthAction?.(month, list)}
            </header>
            <ul className="divide-y divide-slate-200">
              {list.map((r) => (
                <Fragment key={r.classId + r.month}>
                  <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{r.className}</p>
                      <p className="text-xs text-slate-500">
                        {[showTeacher && r.teacherName, showCentre && r.orgName].filter(Boolean).join(' · ')}
                        {(showTeacher || showCentre) && ' · '}
                        Income <Money cents={r.grossIncomeCents} /> × {r.shareBps === null ? 'mixed %' : formatBps(r.shareBps)}
                      </p>
                    </div>
                    <div className="text-right">
                      <Money cents={r.shareAmountCents} className="block font-bold" />
                      <RevenueStatusBadge status={r.status} />
                    </div>
                    {actions && <div className="w-full sm:w-auto">{actions(r)}</div>}
                  </li>
                </Fragment>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
