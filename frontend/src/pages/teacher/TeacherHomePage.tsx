import { useState } from 'react'
import { Link } from 'react-router'
import { useMyIncome, useMyRevenueShare, useMySessions } from '../../api/hooks'
import { Badge, EmptyState, LoadingBlock, SectionTitle } from '../../components/ui'
import { Greeting, QuickAction, StatTile } from '../../components/shared'
import { formatRange, friendlyDate, sgParts, sgToday } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import type { SessionView } from '../../types/api'
import { useBase } from '../employee/useBase'
import { WalletCard } from '../employee/WalletCard'
import { AttendanceSheet, canTakeAttendance } from './AttendanceSheet'

export default function TeacherHomePage() {
  const ctx = useActiveContext()
  const base = useBase()
  const orgId = ctx.orgId!
  const sessions = useMySessions(orgId)
  const income = useMyIncome(orgId)
  const revenue = useMyRevenueShare(orgId)
  const [attending, setAttending] = useState<SessionView | null>(null)

  const month = sgToday().slice(0, 7)
  const monthIncome = (income.data ?? []).filter((i) => sgParts(i.receivedAt).date.startsWith(month)).reduce((n, i) => n + i.amountCents, 0)
  const owed = (revenue.data ?? []).filter((r) => r.status !== 'paid').reduce((n, r) => n + r.shareAmountCents, 0)
  const all = sessions.data ?? []
  const upcoming = all.filter((s) => Date.parse(s.booking.period.end) > Date.now()).slice(0, 4)
  const needAttendance = all.filter((s) => canTakeAttendance(s) && s.session.status === 'scheduled')

  return (
    <div className="space-y-8">
      <Greeting>Your classes, rooms and income at this centre.</Greeting>

      {/* phones: the two amounts side by side under the count, three in a row left them too narrow */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <StatTile className="col-span-2 sm:col-span-1" icon="calendar" label="Upcoming sessions" value={all.filter((s) => Date.parse(s.booking.period.end) > Date.now()).length} to={`${base}/classes`} />
        <StatTile icon="cash" label="Income this month" cents={monthIncome} to={`${base}/income`} tone="green" />
        <StatTile icon="chart" label="Revenue share owed" cents={owed} to={`${base}/income`} tone="amber" />
      </div>

      {needAttendance.length > 0 && (
        <section className="rounded-lg bg-amber-50 p-4 ring-1 ring-amber-200">
          <p className="font-bold text-amber-900">Attendance needed</p>
          <ul className="mt-2 space-y-2">
            {needAttendance.map((s) => (
              <li key={s.session.id} className="flex items-center justify-between gap-3">
                <span className="text-sm text-amber-900">
                  {s.className} · {friendlyDate(s.booking.period.start)}
                </span>
                <button onClick={() => setAttending(s)} className="min-h-10 rounded-lg bg-[var(--surface)] px-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-300">
                  Take attendance
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <QuickAction to={`${base}/book`} icon="calendarPlus" title="Book a room" text="For a class session" />
        <QuickAction to={`${base}/income`} icon="cash" title="Report income" text="Fees students paid you" />
      </div>

      <section>
        <SectionTitle action={<Link to={`${base}/classes`} className="-my-3 -mr-2 px-2 py-3 text-sm font-semibold text-brand-700">All classes</Link>}>
          Upcoming classes
        </SectionTitle>
        {sessions.isPending ? (
          <LoadingBlock />
        ) : upcoming.length === 0 ? (
          <EmptyState icon="calendar" title="No upcoming classes">
            <Link to={`${base}/book`} className="font-semibold text-brand-700">Book a room for a class</Link>
          </EmptyState>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((s) => (
              <li key={s.session.id} className="flex items-center gap-3 rounded-xl surface p-3 ">
                <div className="w-16 shrink-0 rounded-xl bg-brand-50 py-2 text-center">
                  <p className="text-xs font-semibold text-brand-700">{friendlyDate(s.booking.period.start)}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{s.className}</p>
                  <p className="text-sm text-slate-500">
                    {formatRange(s.booking.period)} · {s.booking.room.name}
                  </p>
                </div>
                <Badge tone={s.classFormat === 'group' ? 'violet' : 'brand'}>{s.classFormat === 'group' ? `Group · ${s.students.length}` : '1-to-1'}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <WalletCard />
      <AttendanceSheet session={attending} onClose={() => setAttending(null)} />
    </div>
  )
}
