import { Link } from 'react-router'
import { useMyBookings, useMyTransactions } from '../../api/hooks'
import { BookingCard, isUpcoming } from '../../components/BookingCard'
import { Greeting, QuickAction } from '../../components/shared'
import { TransactionRow } from '../../components/TransactionRow'
import { EmptyState, LoadingBlock, SectionTitle } from '../../components/ui'
import { useActiveContext } from '../../session/SessionContext'
import { useBase } from './useBase'
import { WalletCard } from './WalletCard'

export default function EmployeeHomePage() {
  const ctx = useActiveContext()
  const base = useBase()
  const bookings = useMyBookings(ctx.orgId!)
  const txns = useMyTransactions()
  const upcoming = (bookings.data ?? []).filter(isUpcoming).slice(0, 3)

  return (
    <div className="space-y-8">
      <Greeting />

      <WalletCard />

      <div className="grid grid-cols-2 gap-3">
        <QuickAction to={`${base}/book`} icon="calendarPlus" title="Book a room" text="Rooms or seats" />
        <QuickAction to={`${base}/pantry`} icon="coffee" title="Pantry" text="Kopi, teh & snacks" />
      </div>

      <section>
        <SectionTitle action={<Link to={`${base}/bookings`} className="text-sm font-semibold text-brand-700">See all</Link>}>
          Upcoming bookings
        </SectionTitle>
        {bookings.isPending ? (
          <LoadingBlock />
        ) : upcoming.length === 0 ? (
          <EmptyState icon="calendarPlus" title="Nothing booked yet">
            <Link to={`${base}/book`} className="font-semibold text-brand-700">Book a room or seat</Link>
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {upcoming.map((b) => (
              <BookingCard key={b.id} b={b} />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle action={<Link to={`${base}/wallet`} className="text-sm font-semibold text-brand-700">All activity</Link>}>
          Recent activity
        </SectionTitle>
        <div className="rounded-2xl glass px-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
          {txns.isPending ? (
            <LoadingBlock />
          ) : (
            <ul className="divide-y divide-slate-100">
              {(txns.data ?? []).slice(0, 4).map((t) => (
                <TransactionRow key={t.id} t={t} showWallet />
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}

