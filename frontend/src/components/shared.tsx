import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'
import { formatBps } from '../lib/money'
import { formatMonth } from '../lib/time'
import { useActiveContext, useSession } from '../session/SessionContext'
import type { Cents } from '../types'
import type { RevenueMonthRow } from '../types/api'
import { Icon, type IconName } from './icons'
import { FitMoney, Money } from './Money'
import { Badge, cx } from './ui'
import { useLiquidGlass } from '../brand/liquidGlass'
import { MovingGradient } from '../brand/MovingGradient'

function todayLabel(): string {
  return new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
}

function greeting(): string {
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

const VIOLET: [string, string, string] = ['#17112a', '#2b1a54', '#48298c']

/**
 * The one big card on a page. `gold` is the wallet: dark ink on a still gold gradient, the same for every account,
 * with a light that sweeps across every few seconds (.gold-card in index.css). Otherwise it's the student's next class.
 */
export function HeroCard({ children, className, gold }: { children: ReactNode; className?: string; gold?: boolean }) {
  const lens = useLiquidGlass<HTMLDivElement>({ strength: 24, blur: 2, saturate: gold ? 1.2 : 1.9 })
  return (
    <div ref={lens} className={cx('glass-hero relative isolate overflow-hidden rounded-[22px] p-5 sm:p-6', gold ? 'gold-card text-[#2b1d05]' : 'graphite text-white', className)}>
      {!gold && <MovingGradient side="dusk" colors={VIOLET} bare />}
      {/* keep the text legible over the drift */}
      {!gold && <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-black/35 via-black/10 to-transparent" />}
      <div className="relative">{children}</div>
    </div>
  )
}

/** A figure with its label: no icon box, just the number set large. `icon` is kept for callers but not drawn. */
const STAT_SIZE = 'clamp(1.3rem, 5.4vw, 1.75rem)'

/** `value` is a count, `cents` an amount of money (which shrinks to fit the tile). */
export function StatTile({ label, value, cents, to, tone = 'brand', className }: { label: string; value?: ReactNode; cents?: Cents; icon?: IconName; to?: string; tone?: 'brand' | 'amber' | 'green'; className?: string }) {
  const toneClass = { brand: 'text-slate-900', amber: 'text-amber-800', green: 'text-emerald-800' }[tone]
  const body = (
    <>
      <span className={cx('block font-display leading-none tabular-nums', toneClass)} style={{ fontSize: STAT_SIZE }}>
        {cents === undefined ? value : <FitMoney cents={cents} size={STAT_SIZE} />}
      </span>
      <span className="mt-1.5 block text-sm text-slate-500">{label}</span>
    </>
  )
  const cls = cx('block rounded-xl surface px-4 py-4', className)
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

function RevenueStatusBadge({ status }: { status: RevenueMonthRow['status'] }) {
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
            <header className="flex flex-wrap items-center justify-between gap-2 bg-[var(--inset-bg)] px-4 py-3">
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
                      <p className="font-semibold">{r.className}</p>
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
