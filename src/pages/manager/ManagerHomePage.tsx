import { Link } from 'react-router'
import { useCompanyWallet, useMyBookings, useTeamSpending } from '../../api/hooks'
import { BookingCard, isUpcoming } from '../../components/BookingCard'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Greeting, QuickAction } from '../../components/shared'
import { Card, EmptyState, LoadingBlock, SectionTitle } from '../../components/ui'
import { formatMonth, sgToday } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import { useBase } from '../employee/useBase'
import { WalletCard } from '../employee/WalletCard'

export default function ManagerHomePage() {
  const ctx = useActiveContext()
  const base = useBase()
  const orgId = ctx.orgId!
  const month = sgToday().slice(0, 7)
  const spending = useTeamSpending(orgId, month)
  const company = useCompanyWallet(orgId)
  const bookings = useMyBookings(orgId)
  const upcoming = (bookings.data ?? []).filter(isUpcoming).slice(0, 3)

  return (
    <div className="space-y-8">
      <Greeting />
      <WalletCard />

      <Link to={`${base}/company`} className="flex items-center gap-4 rounded-2xl glass p-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70 transition hover:ring-brand-200">
        <span className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <Icon name="building" className="size-6" />
        </span>
        <span className="flex-1">
          <span className="block text-sm text-slate-500">{ctx.orgName} company wallet</span>
          <span className="block text-xl font-extrabold">{company.data ? <Money cents={company.data.balanceCents} /> : '…'}</span>
        </span>
        <Icon name="chevronRight" className="text-slate-400" />
      </Link>

      <div className="grid grid-cols-3 gap-3">
        <QuickAction to={`${base}/book`} icon="calendarPlus" title="Book" text="Rooms or seats" />
        <QuickAction to={`${base}/team`} icon="users" title="Team" text="Spending & top-ups" />
        <QuickAction to={`${base}/pantry`} icon="coffee" title="Pantry" text="Drinks & snacks" />
      </div>

      <section>
        <SectionTitle action={<Link to={`${base}/team`} className="text-sm font-semibold text-brand-700">Details</Link>}>
          Team spending · {formatMonth(month)}
        </SectionTitle>
        <Card>
          {spending.isPending ? (
            <LoadingBlock />
          ) : spending.data ? (
            <>
              <p className="text-3xl font-extrabold tracking-tight">
                <Money cents={spending.data.totalCents} />
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 text-sm text-slate-500">
                <span>Rooms <Money cents={spending.data.bookingsCents} className="font-semibold text-slate-700" /></span>
                <span>Pantry <Money cents={spending.data.pantryCents} className="font-semibold text-slate-700" /></span>
                {spending.data.refundsCents > 0 && (
                  <span>Refunds −<Money cents={spending.data.refundsCents} className="font-semibold text-slate-700" /></span>
                )}
              </div>
            </>
          ) : null}
        </Card>
      </section>

      <section>
        <SectionTitle action={<Link to={`${base}/bookings`} className="text-sm font-semibold text-brand-700">See all</Link>}>
          My upcoming bookings
        </SectionTitle>
        {bookings.isPending ? (
          <LoadingBlock />
        ) : upcoming.length === 0 ? (
          <EmptyState icon="calendarPlus" title="Nothing booked yet" />
        ) : (
          <div className="space-y-3">
            {upcoming.map((b) => (
              <BookingCard key={b.id} b={b} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
