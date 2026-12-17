import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'
import { formatBps } from '../lib/money'
import { formatMonth } from '../lib/time'
import { useActiveContext, useSession } from '../session/SessionContext'
import type { RevenueMonthRow } from '../types/api'
import { Icon, type IconName } from './icons'
import { Money } from './Money'
import { Badge, cx } from './ui'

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
      <p className="text-sm font-medium text-slate-500" data-testid="active-org">
        {ctx.orgName}
      </p>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        {greeting()}, {me?.user.fullName.split(' ')[0]}
      </h1>
      {children && <p className="mt-1 text-slate-500">{children}</p>}
    </div>
  )
}

export function StatTile({ label, value, icon, to, tone = 'brand' }: { label: string; value: ReactNode; icon: IconName; to?: string; tone?: 'brand' | 'amber' | 'green' }) {
  const toneClass = { brand: 'bg-brand-50 text-brand-600', amber: 'bg-amber-50 text-amber-600', green: 'bg-emerald-50 text-emerald-600' }[tone]
  const body = (
    <>
      <span className={cx('mb-2 grid size-9 place-items-center rounded-lg', toneClass)}>
        <Icon name={icon} className="size-5" />
      </span>
      <span className="block text-xl font-extrabold tracking-tight tabular-nums">{value}</span>
      <span className="block text-sm text-slate-500">{label}</span>
    </>
  )
  const cls = 'block rounded-2xl glass p-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70'
  return to ? (
    <Link to={to} className={cx(cls, 'transition hover:ring-brand-200 active:scale-[.98]')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function QuickAction({ to, icon, title, text }: { to: string; icon: IconName; title: string; text: string }) {
  return (
    <Link to={to} className="group rounded-2xl glass p-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70 transition hover:ring-brand-200 active:scale-[.98]">
      <span className="mb-3 grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600 group-hover:bg-brand-100">
        <Icon name={icon} className="size-6" />
      </span>
      <span className="block font-bold">{title}</span>
      <span className="block text-sm text-slate-500">{text}</span>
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
          <section key={month} className="overflow-hidden rounded-2xl glass shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
            <header className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3">
              <div>
                <h3 className="font-bold">{formatMonth(month)}</h3>
                <p className="text-xs text-slate-500">
                  Income <Money cents={gross} /> · Share <Money cents={share} className="font-semibold text-slate-700" />
                </p>
              </div>
              {monthAction?.(month, list)}
            </header>
            <ul className="divide-y divide-slate-100">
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
