import type { ReactNode } from 'react'
import { formatRange, friendlyDate } from '../lib/time'
import type { BookingView } from '../types/api'
import { Icon } from './icons'
import { Money } from './Money'
import { Badge } from './ui'

export function describeScope(b: Pick<BookingView, 'scope' | 'seatCount' | 'seatLabels'>): string {
  if (b.scope === 'whole_room') return 'Whole room'
  if (b.seatLabels.length > 0) return `${b.seatLabels.length === 1 ? 'Seat' : 'Seats'} ${b.seatLabels.join(', ')}`
  return `${b.seatCount} ${b.seatCount === 1 ? 'seat' : 'seats'} · free sitting`
}

export function isUpcoming(b: BookingView): boolean {
  return (b.status === 'confirmed' || b.status === 'pending_payment') && Date.parse(b.period.end) > Date.now()
}

export function BookingStatusBadge({ b }: { b: BookingView }) {
  const rr = b.refundRequest
  if (b.status === 'cancelled') return <Badge>Cancelled</Badge>
  if (rr?.status === 'pending') return <Badge tone="amber">Cancellation requested</Badge>
  if (b.status === 'no_show') return <Badge tone="rose">No-show</Badge>
  if (b.status === 'completed' || Date.parse(b.period.end) <= Date.now()) return <Badge>Completed</Badge>
  if (Date.parse(b.period.start) <= Date.now()) return <Badge tone="accent">Happening now</Badge>
  if (b.status === 'pending_payment') return <Badge tone="amber">Awaiting payment</Badge>
  return <Badge tone="green">Confirmed</Badge>
}

export function BookingCard({ b, action, footer }: { b: BookingView; action?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="rounded-2xl glass p-4 shadow-glass inset-shadow-glass ring-1 ring-sky-200/70">
      <div className="flex items-start gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <Icon name={b.scope === 'whole_room' ? 'door' : 'seat'} className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 className="font-bold">{b.room.name}</h3>
            <BookingStatusBadge b={b} />
          </div>
          <p className="mt-0.5 text-sm text-slate-600">
            {friendlyDate(b.period.start)} · {formatRange(b.period)}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-sm text-slate-500">
            <span>{describeScope(b)}</span>
            <Money cents={b.priceCents} className="font-semibold text-slate-700" />
          </div>
        </div>
      </div>
      {footer}
      {action && <div className="mt-3 flex justify-end">{action}</div>}
    </div>
  )
}
