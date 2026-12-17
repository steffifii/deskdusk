import { useState } from 'react'
import { Link } from 'react-router'
import { useTeam, useTeamBookings, useTeamSpending } from '../../api/hooks'
import { BookingCard, isUpcoming } from '../../components/BookingCard'
import { Money } from '../../components/Money'
import { Card, EmptyState, LoadingBlock, PageHeader, SectionTitle, Segmented } from '../../components/ui'
import { formatMonth, prevMonth, sgToday } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import { useBase } from '../employee/useBase'

export default function TeamPage() {
  const ctx = useActiveContext()
  const base = useBase()
  const orgId = ctx.orgId!
  const thisMonth = sgToday().slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [bookingTab, setBookingTab] = useState<'upcoming' | 'past'>('upcoming')
  const team = useTeam(orgId)
  const spending = useTeamSpending(orgId, month)
  const bookings = useTeamBookings(orgId)

  const allBookings = bookings.data ?? []
  const shown = bookingTab === 'upcoming' ? allBookings.filter(isUpcoming) : allBookings.filter((b) => !isUpcoming(b)).reverse()
  const maxTotal = Math.max(1, ...(spending.data?.byMember.map((m) => m.totalCents) ?? [1]))

  return (
    <div className="space-y-8">
      <PageHeader title="My team" subtitle={`People who report to you at ${ctx.orgName}.`} />

      <section>
        <SectionTitle>Team members</SectionTitle>
        {team.isPending ? (
          <LoadingBlock />
        ) : team.data?.length === 0 ? (
          <EmptyState icon="users" title="Nobody reports to you here yet" />
        ) : (
          <ul className="space-y-2">
            {team.data?.map((m) => (
              <li key={m.userId} className="flex items-center gap-3 rounded-2xl glass p-3 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">
                  {m.fullName.split(' ').map((p) => p[0]).join('')}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{m.fullName}</p>
                  <p className="truncate text-sm text-slate-500">
                    {m.roleName} · spent <Money cents={m.monthSpendCents} /> this month
                  </p>
                </div>
                <div className="text-right">
                  <Money cents={m.balanceCents} className="block font-bold" />
                  <Link to={`${base}/topup?wallet=${m.walletId}`} className="inline-flex min-h-9 items-center text-sm font-semibold text-brand-700">
                    Top up
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle>Spending summary</SectionTitle>
        <Segmented
          value={month}
          onChange={setMonth}
          options={[
            { value: thisMonth, label: formatMonth(thisMonth) },
            { value: prevMonth(thisMonth), label: formatMonth(prevMonth(thisMonth)) },
          ]}
        />
        <Card className="mt-3">
          {!spending.data ? (
            <LoadingBlock />
          ) : (
            <>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <p className="text-3xl font-extrabold">
                  <Money cents={spending.data.totalCents} />
                </p>
                <p className="text-sm text-slate-500">
                  Rooms <Money cents={spending.data.bookingsCents} /> · Pantry <Money cents={spending.data.pantryCents} />
                  {spending.data.refundsCents > 0 && (
                    <>
                      {' '}
                      · Refunds −<Money cents={spending.data.refundsCents} />
                    </>
                  )}
                </p>
              </div>
              <p className="mt-1 text-sm text-slate-500">
                Paid from own wallets <Money cents={spending.data.totalCents - spending.data.companyWalletCents} /> · From company wallet{' '}
                <Money cents={spending.data.companyWalletCents} />
              </p>
              <ul className="mt-4 space-y-3">
                {spending.data.byMember.map((m) => (
                  <li key={m.userId}>
                    <div className="flex justify-between text-sm">
                      <span className="font-semibold">{m.fullName}</span>
                      <Money cents={m.totalCents} className="font-semibold" />
                    </div>
                    {m.companyWalletCents !== 0 && (
                      <p className="text-xs text-slate-500">
                        <Money cents={m.totalCents - m.companyWalletCents} /> own wallet · <Money cents={m.companyWalletCents} /> company wallet
                      </p>
                    )}
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100" title={`Rooms and pantry for ${m.fullName}`}>
                      <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(0, (m.totalCents / maxTotal) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </section>

      <section>
        <SectionTitle>Team bookings</SectionTitle>
        <Segmented
          value={bookingTab}
          onChange={setBookingTab}
          options={[
            { value: 'upcoming', label: 'Upcoming' },
            { value: 'past', label: 'Past & cancelled' },
          ]}
        />
        <div className="mt-3 space-y-3">
          {bookings.isPending ? (
            <LoadingBlock />
          ) : shown.length === 0 ? (
            <EmptyState icon="calendarPlus" title="No bookings" />
          ) : (
            shown.map((b) => <BookingCard key={b.id} b={b} footer={<p className="mt-2 text-sm text-slate-500">Booked by {b.bookedByName}</p>} />)
          )}
        </div>
      </section>
    </div>
  )
}
