// The booking transaction, shared by employees, managers and teachers.
import type { Booking, User } from '../../types'
import type { BookingRequest } from '../../types/api'
import type { MockDb } from './db'
import { validateAndQuote } from './rules'
import { nowIso, postTxn, userWallet, uuid } from './util'

/** Re-checks every rule, pays from the user's own wallet and confirms the booking. */
export function bookRoom(d: MockDb, user: User, req: BookingRequest, description?: string): Booking {
  const quote = validateAndQuote(d, req)
  const wallet = userWallet(d, user.id)
  const room = d.rooms.find((r) => r.id === req.roomId)!
  const id = uuid()
  const txn = postTxn(d, {
    walletId: wallet.id,
    txnType: 'room_booking',
    amountCents: -quote.priceCents,
    referenceType: 'booking',
    referenceId: id,
    createdByUserId: user.id,
    description: description ?? `${room.name} booking`,
  })
  const period = { start: req.start, end: req.end }
  const booking: Booking = {
    id,
    roomId: room.id,
    bookedByUserId: user.id,
    orgId: req.orgId,
    scope: req.scope,
    seatCount: quote.seatCount,
    period,
    status: 'confirmed',
    priceCents: quote.priceCents,
    paidFromWalletId: wallet.id,
    walletTransactionId: txn.id,
    createdAt: nowIso(),
    cancelledAt: null,
  }
  d.bookings.push(booking)
  for (const seatId of req.scope === 'seats' ? (req.seatIds ?? []) : []) {
    d.bookingSeats.push({ bookingId: id, seatId, period, isActive: true })
  }
  return booking
}
