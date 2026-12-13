// Bookings. Real backend: POST /bookings/quote, POST /bookings, GET /bookings/mine?orgId=,
// POST /bookings/:id/refund-requests
import type { RefundRequest, UUID } from '../types'
import type { BookingQuote, BookingRequest, BookingView } from '../types/api'
import { bookRoom } from './mock/bookingTx'
import { validateAndQuote } from './mock/rules'
import { ApiError, endpoint, nowIso, requireMembership, requireUser, uuid } from './mock/util'
import { bookingView } from './mock/views'

const CAN_BOOK = ['employee', 'manager', 'teacher']

/** Price + rule check without booking anything. */
export function quoteBooking(req: BookingRequest): Promise<BookingQuote> {
  return endpoint((d) => {
    const user = requireUser(d)
    requireMembership(d, user.id, req.orgId, CAN_BOOK)
    const { seatCount: _s, ...quote } = validateAndQuote(d, req)
    void _s
    return quote
  }, 150)
}

/** Validates all booking rules again, pays from the user's wallet and confirms. */
export function createBooking(req: BookingRequest): Promise<BookingView> {
  return endpoint((d) => {
    const user = requireUser(d)
    requireMembership(d, user.id, req.orgId, CAN_BOOK)
    return bookingView(d, bookRoom(d, user, req))
  }, 500)
}

/** Bookings I made for the given organisation (company or centre). */
export function listMyBookings(orgId: UUID): Promise<BookingView[]> {
  return endpoint((d) => {
    const user = requireUser(d)
    requireMembership(d, user.id, orgId)
    return d.bookings
      .filter((b) => b.bookedByUserId === user.id && b.orgId === orgId)
      .sort((a, b) => Date.parse(a.period.start) - Date.parse(b.period.start))
      .map((b) => bookingView(d, b))
  })
}

/** Cancellation never refunds automatically — this only files a request for an admin. */
export function requestCancellation(bookingId: UUID, reason: string): Promise<RefundRequest> {
  return endpoint((d) => {
    const user = requireUser(d)
    const booking = d.bookings.find((b) => b.id === bookingId)
    if (!booking || booking.bookedByUserId !== user.id) throw new ApiError('Booking not found.', 404, 'not_found')
    if (booking.status !== 'confirmed') throw new ApiError('Only confirmed bookings can be cancelled.', 409)
    if (Date.parse(booking.period.start) <= Date.now()) {
      throw new ApiError('This booking has already started, so it can no longer be cancelled.', 409)
    }
    if (d.refundRequests.some((r) => r.bookingId === bookingId && r.status === 'pending')) {
      throw new ApiError('You already asked to cancel this booking.', 409)
    }
    if (!reason.trim()) throw new ApiError('Please tell us why you want to cancel.', 422)
    const request: RefundRequest = {
      id: uuid(),
      bookingId,
      requestedByUserId: user.id,
      reason: reason.trim(),
      requestedCents: booking.priceCents,
      approvedCents: null,
      status: 'pending',
      decidedByUserId: null,
      decidedAt: null,
      walletTransactionId: null,
      createdAt: nowIso(),
    }
    d.refundRequests.push(request)
    return request
  }, 400)
}
