import { useState } from 'react'
import { Link } from 'react-router'
import { useMyBookings, useRequestCancellation } from '../../api/hooks'
import { BookingCard, describeScope, isUpcoming } from '../../components/BookingCard'
import { Money } from '../../components/Money'
import { Button, EmptyState, ErrorBanner, Field, InfoBanner, LoadingBlock, PageHeader, Segmented, Sheet, inputClass } from '../../components/ui'
import { formatCents } from '../../lib/money'
import { formatDateTime, formatRange, friendlyDate } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import type { BookingView } from '../../types/api'
import { useBase } from './useBase'

type Tab = 'upcoming' | 'past'

export default function MyBookingsPage() {
  const ctx = useActiveContext()
  const base = useBase()
  const bookings = useMyBookings(ctx.orgId!)
  const [tab, setTab] = useState<Tab>('upcoming')
  const [cancelling, setCancelling] = useState<BookingView | null>(null)

  const all = bookings.data ?? []
  const upcoming = all.filter(isUpcoming)
  const past = all.filter((b) => !isUpcoming(b)).reverse()
  const list = tab === 'upcoming' ? upcoming : past

  return (
    <div>
      <PageHeader title="My bookings" subtitle={`Rooms and seats you booked for ${ctx.orgName}.`} />
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'upcoming', label: `Upcoming (${upcoming.length})` },
          { value: 'past', label: `Past & cancelled (${past.length})` },
        ]}
      />
      <div className="mt-4 space-y-3">
        {bookings.isPending ? (
          <LoadingBlock />
        ) : list.length === 0 ? (
          <EmptyState icon="calendarPlus" title={tab === 'upcoming' ? 'No upcoming bookings' : 'No past bookings'}>
            {tab === 'upcoming' && (
              <Link to={`${base}/book`} className="font-semibold text-brand-700">
                Book a room or seat
              </Link>
            )}
          </EmptyState>
        ) : (
          list.map((b) => (
            <BookingCard
              key={b.id}
              b={b}
              footer={<RefundNote b={b} />}
              action={
                canRequestCancel(b) ? (
                  <Button size="md" variant="secondary" onClick={() => setCancelling(b)}>
                    Request cancellation
                  </Button>
                ) : undefined
              }
            />
          ))
        )}
      </div>

      <CancelSheet booking={cancelling} onClose={() => setCancelling(null)} />
    </div>
  )
}

function canRequestCancel(b: BookingView): boolean {
  return b.status === 'confirmed' && Date.parse(b.period.start) > Date.now() && b.refundRequest?.status !== 'pending'
}

function RefundNote({ b }: { b: BookingView }) {
  const rr = b.refundRequest
  if (!rr) return null
  const text =
    rr.status === 'pending'
      ? `You asked to cancel on ${formatDateTime(rr.createdAt)}. An admin will review it — no refund has been made yet.`
      : rr.status === 'approved'
        ? `Cancellation approved. ${formatCents(rr.approvedCents ?? 0)} refunded to your wallet.`
        : 'Your cancellation request was declined. The booking stands.'
  return (
    <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
      {text}
      {rr.reason && <p className="mt-1 text-slate-500 italic">“{rr.reason}”</p>}
    </div>
  )
}

function CancelSheet({ booking, onClose }: { booking: BookingView | null; onClose: () => void }) {
  const request = useRequestCancellation()
  const [reason, setReason] = useState('')
  const [done, setDone] = useState(false)

  const close = () => {
    setReason('')
    setDone(false)
    request.reset()
    onClose()
  }

  const submit = async () => {
    if (!booking) return
    await request.mutateAsync({ bookingId: booking.id, reason })
    setDone(true)
  }

  return (
    <Sheet open={!!booking} onClose={close} title={done ? 'Request sent' : 'Request cancellation'}>
      {booking &&
        (done ? (
          <div>
            <p className="text-slate-600">
              We've sent your request to the Workspace App team. Your booking stays in place until an admin decides. If they approve it, the refund goes back to
              your wallet.
            </p>
            <Button className="mt-5 w-full" onClick={close}>
              OK
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              <p className="font-bold">{booking.room.name}</p>
              <p className="text-slate-600">
                {friendlyDate(booking.period.start)} · {formatRange(booking.period)} · {describeScope(booking)}
              </p>
              <p className="mt-1 text-slate-600">
                Paid <Money cents={booking.priceCents} className="font-semibold" />
              </p>
            </div>
            <InfoBanner tone="amber">Cancelling isn't automatic. An admin reviews each request and may refund in full, in part, or not at all.</InfoBanner>
            <Field label="Why do you want to cancel?">
              <textarea
                className={`${inputClass} min-h-24 py-3`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. The meeting was moved"
                maxLength={500}
              />
            </Field>
            <ErrorBanner error={request.error} />
            <Button className="w-full" disabled={!reason.trim()} loading={request.isPending} onClick={submit}>
              Send request
            </Button>
          </div>
        ))}
    </Sheet>
  )
}
