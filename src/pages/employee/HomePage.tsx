import { Link } from 'react-router'
import { useMyBookings, useMyTransactions } from '../../api/hooks'
import { BookingCard, isUpcoming } from '../../components/BookingCard'
import { Icon, type IconName } from '../../components/icons'
import { TransactionRow } from '../../components/TransactionRow'
import { EmptyState, LoadingBlock, SectionTitle } from '../../components/ui'
import { useActiveContext, useSession } from '../../session/SessionContext'
import { useBase } from './useBase'
import { WalletCard } from './WalletCard'

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function EmployeeHomePage() {
  const { me } = useSession()
  const ctx = useActiveContext()
  const base = useBase()
  const bookings = useMyBookings(ctx.orgId!)
  const txns = useMyTransactions()
  const upcoming = (bookings.data ?? []).filter(isUpcoming).slice(0, 3)

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm font-medium text-slate-500">{ctx.orgName}</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {greeting()}, {me?.user.fullName.split(' ')[0]}
        </h1>
      </div>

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
        <div className="rounded-2xl bg-white px-4 shadow-sm ring-1 ring-slate-200/70">
          {txns.isPending ? (
            <LoadingBlock />
          ) : (
            <ul className="divide-y divide-slate-100">
              {(txns.data ?? []).slice(0, 4).map((t) => (
                <TransactionRow key={t.id} t={t} />
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}

function QuickAction({ to, icon, title, text }: { to: string; icon: IconName; title: string; text: string }) {
  return (
    <Link to={to} className="group rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:ring-brand-200 active:scale-[.98]">
      <span className="mb-3 grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600 group-hover:bg-brand-100">
        <Icon name={icon} className="size-6" />
      </span>
      <span className="block font-bold">{title}</span>
      <span className="block text-sm text-slate-500">{text}</span>
    </Link>
  )
}
