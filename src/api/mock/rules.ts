// Booking rules, simulated the way the real backend would enforce them inside
// the booking transaction (see the EXCLUDE constraints and notes in the schema).
import type { Booking, OrgType, PriceBasis, RoomRate, UUID } from '../../types'
import type { BookingQuote, BookingRequest, RoomAvailability } from '../../types/api'
import { dayOfWeek, formatWallTime, overlaps, sgParts, timeToMinutes } from '../../lib/time'
import type { MockDb } from './db'
import { ApiError } from './util'

const ACTIVE: Booking['status'][] = ['pending_payment', 'confirmed']

export function isActiveBooking(b: Booking): boolean {
  return ACTIVE.includes(b.status)
}

export function getAvailability(
  d: MockDb,
  roomId: UUID,
  period: { start: string; end: string },
  ignoreBookingId?: UUID,
): RoomAvailability {
  const room = d.rooms.find((r) => r.id === roomId)
  if (!room) throw new ApiError('Room not found.', 404, 'not_found')
  const clashing = d.bookings.filter(
    (b) => b.roomId === roomId && b.id !== ignoreBookingId && isActiveBooking(b) && overlaps(b.period, period),
  )
  const seatsInUse = clashing.filter((b) => b.scope === 'seats').reduce((n, b) => n + (b.seatCount ?? 0), 0)
  const takenSeatIds = d.bookingSeats
    .filter((s) => s.isActive && s.bookingId !== ignoreBookingId && overlaps(s.period, period))
    .map((s) => s.seatId)
    .filter((id) => d.seats.some((seat) => seat.id === id && seat.roomId === roomId))
  return {
    roomId,
    capacity: room.capacity,
    wholeRoomTaken: clashing.some((b) => b.scope === 'whole_room'),
    anyBookingOverlaps: clashing.length > 0,
    seatsInUse,
    seatsLeft: Math.max(0, room.capacity - seatsInUse),
    takenSeatIds,
  }
}

/** The rate that covers the whole booking (same SG day, inside the rate's hours). */
export function findRate(
  d: MockDb,
  roomId: UUID,
  audience: OrgType,
  basis: PriceBasis,
  period: { start: string; end: string },
): RoomRate {
  const s = sgParts(period.start)
  const e = sgParts(period.end)
  const endMin = e.date === s.date ? timeToMinutes(e.time) : e.time === '00:00' ? 24 * 60 : -1
  const dow = dayOfWeek(s.date)
  const candidates = d.roomRates.filter(
    (r) =>
      r.roomId === roomId &&
      r.audience === audience &&
      r.priceBasis === basis &&
      (r.dayOfWeek === null || r.dayOfWeek === dow) &&
      r.effectiveFrom <= s.date &&
      (r.effectiveTo === null || r.effectiveTo >= s.date),
  )
  const match = candidates.find(
    (r) => timeToMinutes(r.startTime) <= timeToMinutes(s.time) && endMin > 0 && endMin <= timeToMinutes(r.endTime),
  )
  if (!match) {
    const label = audience === 'company' ? 'Day' : 'Night'
    const windows = candidates.map((r) => `${formatWallTime(r.startTime)}–${formatWallTime(r.endTime)}`)
    throw new ApiError(
      windows.length
        ? `${label} rates for this room apply ${windows.join(', ')}. Please pick a time inside those hours.`
        : `This room has no ${label.toLowerCase()} rate for that day.`,
      422,
      'no_rate',
    )
  }
  return match
}

/** Validates every booking rule and prices the booking. Throws ApiError with a friendly message. */
export function validateAndQuote(
  d: MockDb,
  req: BookingRequest,
  opts: { allowPast?: boolean } = {},
): BookingQuote & { seatCount: number | null } {
  const room = d.rooms.find((r) => r.id === req.roomId && r.isActive)
  if (!room) throw new ApiError('Room not found.', 404, 'not_found')
  const org = d.organisations.find((o) => o.id === req.orgId)
  if (!org) throw new ApiError('Organisation not found.', 404, 'not_found')

  const startMs = Date.parse(req.start)
  const endMs = Date.parse(req.end)
  if (!(endMs > startMs)) throw new ApiError('End time must be after start time.', 422, 'invalid_period')
  if (!opts.allowPast && startMs < Date.now()) throw new ApiError('That time has already passed.', 422, 'in_past')
  const minutes = (endMs - startMs) / 60000
  if (minutes % 30 !== 0) throw new ApiError('Bookings are in 30-minute steps.', 422, 'invalid_period')

  const period = { start: req.start, end: req.end }
  const avail = getAvailability(d, room.id, period)
  let seatCount: number | null = null

  if (req.scope === 'whole_room') {
    if (avail.anyBookingOverlaps) {
      throw new ApiError(
        avail.wholeRoomTaken
          ? `${room.name} is already booked for part of that time.`
          : `Some seats in ${room.name} are already booked then, so the whole room isn't free.`,
        409,
        'conflict',
      )
    }
  } else {
    if (avail.wholeRoomTaken) throw new ApiError(`${room.name} is booked as a whole room at that time.`, 409, 'conflict')
    const chosen = req.seatIds ?? []
    if (chosen.length > 0) {
      if (room.seatingMode === 'free') throw new ApiError(`${room.name} is free sitting only — choose a seat count.`, 422)
      const unique = new Set(chosen)
      if (unique.size !== chosen.length) throw new ApiError('A seat was chosen twice.', 422)
      for (const id of chosen) {
        const seat = d.seats.find((s) => s.id === id)
        if (!seat || seat.roomId !== room.id || !seat.isActive) throw new ApiError('That seat is not in this room.', 422)
        if (avail.takenSeatIds.includes(id)) {
          throw new ApiError(`Seat ${seat.label} was just booked by someone else. Please pick another.`, 409, 'conflict')
        }
      }
      seatCount = chosen.length
    } else {
      if (room.seatingMode === 'assigned') throw new ApiError(`${room.name} needs chosen seats — tap seats on the map.`, 422)
      seatCount = req.seatCount ?? 0
      if (!Number.isInteger(seatCount) || seatCount < 1) throw new ApiError('Choose at least one seat.', 422)
    }
    if (seatCount > avail.seatsLeft) {
      throw new ApiError(
        avail.seatsLeft === 0
          ? `${room.name} is full at that time.`
          : `Only ${avail.seatsLeft} of ${room.capacity} seats are left in ${room.name} at that time.`,
        409,
        'capacity',
      )
    }
  }

  const audience = org.orgType // company -> day rates, tuition_centre -> night rates
  const priceBasis: PriceBasis = req.scope === 'whole_room' ? 'room_per_hour' : 'seat_per_hour'
  const rate = findRate(d, room.id, audience, priceBasis, period)
  const units = req.scope === 'whole_room' ? 1 : (seatCount ?? 1)
  const hours = minutes / 60
  // integer cents: rate is per hour, bookings are whole half-hours
  const priceCents = Math.round((rate.priceCents * minutes) / 60) * units
  return { audience, priceBasis, rateCents: rate.priceCents, hours, units, priceCents, seatCount }
}
