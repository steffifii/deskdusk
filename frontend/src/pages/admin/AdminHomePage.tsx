import { useAdminOverview } from '../../api/hooks'
import { SERVER } from '../../api/mode'
import { Money } from '../../components/Money'
import { Greeting, QuickAction, StatTile } from '../../components/shared'
import { LoadingBlock } from '../../components/ui'

export default function AdminHomePage() {
  const o = useAdminOverview()
  return (
    <div className="space-y-8">
      <Greeting>Everything happening in the space today.</Greeting>
      {!o.data ? (
        <LoadingBlock />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatTile icon="refresh" label="Refund requests waiting" value={o.data.pendingRefunds} to="/admin/refunds" tone={o.data.pendingRefunds ? 'amber' : 'brand'} />
          <StatTile icon="calendar" label="Bookings today" value={o.data.bookingsToday} to="/admin/calendar" />
          <StatTile icon="card" label="Top-ups this month" value={<Money cents={o.data.topupsThisMonthCents} />} to="/admin/topups" tone="green" />
          <StatTile icon="chart" label="Revenue share not yet paid" value={<Money cents={o.data.unsettledShareCents} />} to="/admin/settlements" />
          <StatTile icon="box" label="Pantry items low on stock" value={o.data.lowStockItems} to="/admin/pantry" tone={o.data.lowStockItems ? 'amber' : 'brand'} />
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <QuickAction to="/admin/rooms" icon="grid" title="Rooms & rates" text="Seats, day & night prices" />
        <QuickAction to="/admin/pantry" icon="box" title="Pantry" text="Items, prices, stock" />
        <QuickAction to="/admin/revenue" icon="chart" title="Revenue share" text="% per centre, teacher, class" />
        <QuickAction to="/admin/settlements" icon="receipt" title="Settlements" text="Invoice and mark paid" />
        <QuickAction to="/admin/refunds" icon="refresh" title="Refunds" text="Approve or reject" />
        <QuickAction to="/admin/topups" icon="card" title="Top-ups" text="Every wallet top-up" />
        {SERVER && <QuickAction to="/admin/organisations" icon="building" title="Organisations" text="Companies and centres" />}
        {SERVER && <QuickAction to="/admin/people" icon="users" title="People" text="Logins, roles, password links" />}
      </div>
    </div>
  )
}
