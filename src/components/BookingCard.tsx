import type { ReactNode } from 'react'
import { formatRange, friendlyDate } from '../lib/time'
import type { BookingView } from '../types/api'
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
  if (Date.parse(b.period.start) <= Date.now()) return <Badge tone="violet">Happening now</Badge>
  if (b.status === 'pending_payment') return <Badge tone="amber">Awaiting payment</Badge>
  return <Badge tone="green">Confirmed</Badge>
}

const SG = 'Asia/Singapore'
/** A torn-off calendar page: day number over the month. */
export function DateStub({ iso }: { iso: string }) {
  const d = new Date(iso)
  const day = new Intl.DateTimeFormat('en-SG', { timeZone: SG, day: 'numeric' }).format(d)
  const month = new Intl.DateTimeFormat('en-SG', { timeZone: SG, month: 'short' }).format(d)
  return (
    <div className="w-11 shrink-0 overflow-hidden rounded-md bg-slate-100 text-center" aria-hidden="true">
      <div className="bg-brand-600 py-0.5 text-[11px] font-semibold text-white">{month}</div>
      <div className="py-1 font-display text-xl leading-none tabular-nums">{day}</div>
    </div>
  )
}

export function BookingCard({ b, action, footer }: { b: BookingView; action?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="rounded-xl surface p-4">
      <div className="flex items-start gap-4">
        <DateStub iso={b.period.start} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <h3 className="font-semibold">{b.room.name}</h3>
            <BookingStatusBadge b={b} />
          </div>
          <p className="mt-0.5 text-sm text-slate-600">
            {friendlyDate(b.period.start)} · {formatRange(b.period)}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-sm text-slate-500">
            <span>{describeScope(b)}</span>
            <Money cents={b.priceCents} className="font-semibold text-slate-800 tabular-nums" />
          </div>
        </div>
      </div>
      {footer}
      {action && <div className="mt-3 flex justify-end">{action}</div>}
    </div>
  )
}
