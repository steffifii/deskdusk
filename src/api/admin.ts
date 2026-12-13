// Platform admin endpoints (users.isPlatformAdmin). Real backend: /admin/*
import type { Cents, DateString, PantryItem, RevenueShareAgreement, RevenueShareSettlement, Room, RoomRate, Seat, TimeString, UUID } from '../types'
import type {
  AdminOverview,
  AgreementView,
  NewAgreement,
  OrgBookingView,
  RefundDecision,
  RefundRequestView,
  RevenueMonthRow,
  RoomAdminView,
  RuleTargets,
  TopupView,
} from '../types/api'
import { addDays, sgTimestamp, sgToday, timeToMinutes } from '../lib/time'
import type { MockDb } from './mock/db'
import { agreementLevel, computeMonth, monthBounds, monthOf, resolveAgreement, revenueRows } from './mock/revenue'
import { isActiveBooking } from './mock/rules'
import { ApiError, endpoint, nowIso, postTxn, requireAdmin, uuid } from './mock/util'
import { orgBookingView, orgName, userName } from './mock/views'

// ---------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------
export function getOverview(): Promise<AdminOverview> {
  return endpoint((d) => {
    requireAdmin(d)
    const today = sgToday()
    const dayStart = Date.parse(sgTimestamp(today, '00:00'))
    const dayEnd = Date.parse(sgTimestamp(addDays(today, 1), '00:00'))
    const month = today.slice(0, 7)
    return {
      pendingRefunds: d.refundRequests.filter((r) => r.status === 'pending').length,
      bookingsToday: d.bookings.filter(
        (b) => b.status !== 'cancelled' && Date.parse(b.period.start) < dayEnd && Date.parse(b.period.end) > dayStart,
      ).length,
      topupsThisMonthCents: d.walletTopups
        .filter((t) => t.status === 'succeeded' && monthOf(t.createdAt) === month)
        .reduce((n, t) => n + t.amountCents, 0),
      unsettledShareCents: revenueRows(d, d.classes)
        .filter((r) => r.status !== 'paid')
        .reduce((n, r) => n + r.shareAmountCents, 0),
      lowStockItems: d.pantryItems.filter((i) => i.isActive && i.stockQty <= 5).length,
    }
  })
}

// ---------------------------------------------------------------------
// Refund requests
// ---------------------------------------------------------------------
function refundView(d: MockDb, id: UUID): RefundRequestView {
  const r = d.refundRequests.find((x) => x.id === id)!
  return {
    ...r,
    booking: orgBookingView(d, d.bookings.find((b) => b.id === r.bookingId)!),
    requestedByName: userName(d, r.requestedByUserId),
    decidedByName: r.decidedByUserId ? userName(d, r.decidedByUserId) : null,
  }
}

export function listRefundRequests(): Promise<RefundRequestView[]> {
  return endpoint((d) => {
    requireAdmin(d)
    return [...d.refundRequests]
      .sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((r) => refundView(d, r.id))
  })
}

/** Approve in full, approve in part (any amount up to what was paid), or reject. */
export function decideRefund(id: UUID, decision: RefundDecision): Promise<RefundRequestView> {
  return endpoint((d) => {
    const admin = requireAdmin(d)
    const r = d.refundRequests.find((x) => x.id === id)
    if (!r) throw new ApiError('Refund request not found.', 404, 'not_found')
    if (r.status !== 'pending') throw new ApiError('This request has already been decided.', 409)
    const booking = d.bookings.find((b) => b.id === r.bookingId)!

    if (decision.action === 'reject') {
      r.status = 'rejected'
      r.approvedCents = 0
    } else {
      const amount = decision.action === 'approve_full' ? r.requestedCents : decision.amountCents
      if (!Number.isInteger(amount) || amount < 0 || amount > r.requestedCents) {
        throw new ApiError(`Refund must be between S$0.00 and the ${(r.requestedCents / 100).toFixed(2)} paid.`, 422)
      }
      if (decision.action === 'approve_partial' && amount === r.requestedCents) {
        throw new ApiError('That is the full amount — use "Approve full refund".', 422)
      }
      if (!isActiveBooking(booking)) throw new ApiError('This booking is no longer active.', 409)
      if (amount > 0) {
        if (!booking.paidFromWalletId) throw new ApiError('No wallet to refund to.', 409)
        const room = d.rooms.find((x) => x.id === booking.roomId)
        const txn = postTxn(d, {
          walletId: booking.paidFromWalletId,
          txnType: 'refund',
          amountCents: amount,
          referenceType: 'booking',
          referenceId: booking.id,
          createdByUserId: admin.id,
          description: `Refund: ${room?.name ?? 'room'} booking${amount < r.requestedCents ? ' (partial)' : ''}`,
        })
        r.walletTransactionId = txn.id
      }
      r.status = 'approved'
      r.approvedCents = amount
      // cancelling frees the room and seats again
      booking.status = 'cancelled'
      booking.cancelledAt = nowIso()
      for (const s of d.bookingSeats) if (s.bookingId === booking.id) s.isActive = false
      for (const s of d.classSessions) if (s.bookingId === booking.id) s.status = 'cancelled'
    }
    r.decidedByUserId = admin.id
    r.decidedAt = nowIso()
    return refundView(d, r.id)
  }, 400)
}

// ---------------------------------------------------------------------
// Revenue share rules: class > teacher > centre, each with an effective-from date
// ---------------------------------------------------------------------
export function agreementView(d: MockDb, a: RevenueShareAgreement): AgreementView {
  const today = sgToday()
  return {
    ...a,
    orgName: orgName(d, a.orgId),
    level: agreementLevel(a),
    teacherName: a.teacherUserId ? userName(d, a.teacherUserId) : null,
    className: a.classId ? (d.classes.find((c) => c.id === a.classId)?.name ?? null) : null,
    isCurrent: a.effectiveFrom <= today && (a.effectiveTo === null || a.effectiveTo >= today),
  }
}

export function listRuleTargets(): Promise<RuleTargets[]> {
  return endpoint((d) => {
    requireAdmin(d)
    const teacherRole = d.roles.find((r) => r.code === 'teacher')!.id
    return d.organisations
      .filter((o) => o.orgType === 'tuition_centre' && o.isActive)
      .map((o) => ({
        orgId: o.id,
        orgName: o.name,
        centreShareBps: centreRuleOn(d, o.id, sgToday())?.shareBps ?? null,
        teachers: d.orgMemberships
          .filter((m) => m.orgId === o.id && m.roleId === teacherRole && m.isActive)
          .map((m) => ({ userId: m.userId, fullName: userName(d, m.userId) })),
        classes: d.classes
          .filter((c) => c.orgId === o.id && c.isActive)
          .map((c) => ({ id: c.id, name: c.name, teacherName: userName(d, c.teacherUserId), currentShareBps: resolveAgreement(d, c, sgToday())?.shareBps ?? null })),
      }))
  })
}

/** The centre-wide default rule in effect on a date. */
function centreRuleOn(d: MockDb, orgId: UUID, date: string) {
  return (
    d.revenueShareAgreements
      .filter((a) => a.orgId === orgId && !a.classId && !a.teacherUserId && a.effectiveFrom <= date && (a.effectiveTo === null || a.effectiveTo >= date))
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null
  )
}

export function listAgreements(): Promise<AgreementView[]> {
  return endpoint((d) => {
    requireAdmin(d)
    const order = { centre: 0, teacher: 1, class: 2 }
    return d.revenueShareAgreements
      .map((a) => agreementView(d, a))
      .sort((a, b) => a.orgName.localeCompare(b.orgName) || order[a.level] - order[b.level] || b.effectiveFrom.localeCompare(a.effectiveFrom))
  })
}

const sameTarget = (a: RevenueShareAgreement, b: { orgId: UUID; teacherUserId: UUID | null; classId: UUID | null }) =>
  a.orgId === b.orgId && a.teacherUserId === b.teacherUserId && a.classId === b.classId

/**
 * Adds a new % from a date. The previous rule for the same centre/teacher/class is closed the day before,
 * so income before that date keeps the old %, and settlements keep the % they were calculated with.
 */
export function addAgreement(input: NewAgreement): Promise<AgreementView> {
  return endpoint((d) => {
    requireAdmin(d)
    const org = d.organisations.find((o) => o.id === input.orgId && o.orgType === 'tuition_centre')
    if (!org) throw new ApiError('Pick a tuition centre.', 422)
    const target = { orgId: org.id, teacherUserId: input.classId ? null : input.teacherUserId, classId: input.classId }
    if (target.teacherUserId) {
      const teacherRole = d.roles.find((r) => r.code === 'teacher')!.id
      if (!d.orgMemberships.some((m) => m.orgId === org.id && m.userId === target.teacherUserId && m.roleId === teacherRole)) {
        throw new ApiError("That teacher doesn't teach at this centre.", 422)
      }
    }
    if (target.classId && !d.classes.some((c) => c.id === target.classId && c.orgId === org.id)) {
      throw new ApiError('That class is not at this centre.', 422)
    }
    if (!Number.isInteger(input.shareBps) || input.shareBps < 0 || input.shareBps > 10000) {
      throw new ApiError('The share must be between 0% and 100%.', 422)
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveFrom)) throw new ApiError('Pick an "effective from" date.', 422)

    const siblings = d.revenueShareAgreements.filter((a) => sameTarget(a, target))
    if (siblings.some((a) => a.effectiveFrom === input.effectiveFrom)) {
      throw new ApiError('There is already a rule for this starting on that date.', 409)
    }
    const before = siblings.filter((a) => a.effectiveFrom < input.effectiveFrom).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]
    const after = siblings.filter((a) => a.effectiveFrom > input.effectiveFrom).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0]
    if (before && (before.effectiveTo === null || before.effectiveTo >= input.effectiveFrom)) {
      before.effectiveTo = addDays(input.effectiveFrom, -1)
    }
    const rule: RevenueShareAgreement = {
      id: uuid(),
      ...target,
      shareBps: input.shareBps,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: after ? addDays(after.effectiveFrom, -1) : null,
    }
    d.revenueShareAgreements.push(rule)
    return agreementView(d, rule)
  }, 400)
}

/** Only rules that haven't started yet can be removed; the previous rule is re-opened. */
export function removeAgreement(id: UUID): Promise<void> {
  return endpoint((d) => {
    requireAdmin(d)
    const rule = d.revenueShareAgreements.find((a) => a.id === id)
    if (!rule) throw new ApiError('Rule not found.', 404, 'not_found')
    if (rule.effectiveFrom <= sgToday()) {
      throw new ApiError('This rule has already started. Add a new rule with a later date instead.', 409)
    }
    const prev = d.revenueShareAgreements.find((a) => sameTarget(a, rule) && a.effectiveTo === addDays(rule.effectiveFrom, -1))
    if (prev) prev.effectiveTo = rule.effectiveTo
    d.revenueShareAgreements = d.revenueShareAgreements.filter((a) => a.id !== id)
  }, 300)
}

// ---------------------------------------------------------------------
// Settlements
// ---------------------------------------------------------------------
export function listRevenueRows(): Promise<RevenueMonthRow[]> {
  return endpoint((d) => {
    requireAdmin(d)
    return revenueRows(d, d.classes)
  })
}

/** Snapshot every unsettled class for a finished month into a settlement (status: pending). */
export function createSettlements(month: string): Promise<number> {
  return endpoint((d) => {
    requireAdmin(d)
    if (month >= sgToday().slice(0, 7)) throw new ApiError('You can only settle months that have ended.', 422)
    const { start, end } = monthBounds(month)
    let created = 0
    for (const cls of d.classes) {
      if (d.revenueShareSettlements.some((s) => s.classId === cls.id && s.periodStart === start)) continue
      const c = computeMonth(d, cls, month)
      if (c.gross === 0) continue
      const agreementId = resolveAgreement(d, cls, end)?.id ?? c.agreementId
      if (!agreementId) throw new ApiError(`${cls.name} has no revenue share rule for ${month}.`, 409)
      const s: RevenueShareSettlement = {
        id: uuid(),
        classId: cls.id,
        agreementId,
        periodStart: start,
        periodEnd: end,
        grossIncomeCents: c.gross,
        // if the % changed mid-month, store the effective blended %
        shareBps: c.bps ?? Math.round((c.share * 10000) / c.gross),
        shareAmountCents: c.share,
        status: 'pending',
        walletTransactionId: null,
        createdAt: nowIso(),
      }
      d.revenueShareSettlements.push(s)
      created++
    }
    if (created === 0) throw new ApiError('Nothing left to settle for that month.', 409)
    return created
  }, 400)
}

export function setSettlementStatus(id: UUID, status: 'invoiced' | 'paid'): Promise<void> {
  return endpoint((d) => {
    requireAdmin(d)
    const s = d.revenueShareSettlements.find((x) => x.id === id)
    if (!s) throw new ApiError('Settlement not found.', 404, 'not_found')
    const order = { pending: 0, invoiced: 1, paid: 2 }
    if (order[status] <= order[s.status]) throw new ApiError(`This settlement is already ${s.status}.`, 409)
    s.status = status
  }, 300)
}

// ---------------------------------------------------------------------
// Bookings calendar + top-ups
// ---------------------------------------------------------------------
export function listBookingsOn(date: DateString): Promise<OrgBookingView[]> {
  return endpoint((d) => {
    requireAdmin(d)
    const from = Date.parse(sgTimestamp(date, '00:00'))
    const to = Date.parse(sgTimestamp(addDays(date, 1), '00:00'))
    return d.bookings
      .filter((b) => b.status !== 'cancelled' && Date.parse(b.period.start) < to && Date.parse(b.period.end) > from)
      .sort((a, b) => Date.parse(a.period.start) - Date.parse(b.period.start))
      .map((b) => orgBookingView(d, b))
  })
}

export function listTopups(): Promise<TopupView[]> {
  return endpoint((d) => {
    requireAdmin(d)
    return [...d.walletTopups]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((t) => {
        const w = d.wallets.find((x) => x.id === t.walletId)
        return {
          ...t,
          paidByName: userName(d, t.paidByUserId),
          walletOwnerName: w?.userId ? userName(d, w.userId) : `${orgName(d, w?.orgId ?? '')} (company)`,
        }
      })
  })
}

// ---------------------------------------------------------------------
// Rooms, seats, rates
// ---------------------------------------------------------------------
function roomAdminView(d: MockDb, r: Room): RoomAdminView {
  return {
    ...r,
    seats: d.seats.filter((s) => s.roomId === r.id).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })),
    rates: d.roomRates
      .filter((x) => x.roomId === r.id)
      .sort((a, b) => a.audience.localeCompare(b.audience) || a.priceBasis.localeCompare(b.priceBasis)),
  }
}

export function listRoomsAdmin(): Promise<RoomAdminView[]> {
  return endpoint((d) => {
    requireAdmin(d)
    return d.rooms.map((r) => roomAdminView(d, r))
  })
}

function activeSeatCount(d: MockDb, roomId: UUID) {
  return d.seats.filter((s) => s.roomId === roomId && s.isActive).length
}

export function updateRoom(id: UUID, patch: Partial<Pick<Room, 'name' | 'capacity' | 'seatingMode' | 'isActive'>>): Promise<RoomAdminView> {
  return endpoint((d) => {
    requireAdmin(d)
    const room = d.rooms.find((r) => r.id === id)
    if (!room) throw new ApiError('Room not found.', 404, 'not_found')
    const next = { ...room, ...patch }
    if (!next.name.trim()) throw new ApiError('Give the room a name.', 422)
    if (d.rooms.some((r) => r.id !== id && r.name.toLowerCase() === next.name.trim().toLowerCase())) {
      throw new ApiError('Another room already has that name.', 409)
    }
    if (!Number.isInteger(next.capacity) || next.capacity < 1) throw new ApiError('Capacity must be at least 1.', 422)
    if (next.seatingMode !== 'free' && activeSeatCount(d, id) > next.capacity) {
      throw new ApiError(`This room has ${activeSeatCount(d, id)} seats. Remove seats before lowering capacity.`, 422)
    }
    if (next.seatingMode !== 'free' && activeSeatCount(d, id) === 0) {
      throw new ApiError('Add seats before allowing chosen seats.', 422)
    }
    Object.assign(room, { ...next, name: next.name.trim() })
    return roomAdminView(d, room)
  }, 300)
}

export function addSeat(roomId: UUID): Promise<Seat> {
  return endpoint((d) => {
    requireAdmin(d)
    const room = d.rooms.find((r) => r.id === roomId)
    if (!room) throw new ApiError('Room not found.', 404, 'not_found')
    if (activeSeatCount(d, roomId) >= room.capacity) throw new ApiError('All seats are in use — raise the capacity first.', 422)
    const seats = d.seats.filter((s) => s.roomId === roomId)
    // re-activate a removed seat before making a new one
    const inactive = seats.find((s) => !s.isActive)
    if (inactive) {
      inactive.isActive = true
      return inactive
    }
    const prefix = seats[0]?.label.replace(/\d+$/, '') || room.name.trim()[0].toUpperCase()
    const next = Math.max(0, ...seats.map((s) => Number(s.label.replace(/^\D+/, '')) || 0)) + 1
    const seat: Seat = { id: uuid(), roomId, label: `${prefix}${next}`, isActive: true }
    d.seats.push(seat)
    return seat
  }, 250)
}

export function setSeatActive(seatId: UUID, isActive: boolean): Promise<Seat> {
  return endpoint((d) => {
    requireAdmin(d)
    const seat = d.seats.find((s) => s.id === seatId)
    if (!seat) throw new ApiError('Seat not found.', 404, 'not_found')
    if (!isActive) {
      const upcoming = d.bookingSeats.some((bs) => bs.seatId === seatId && bs.isActive && Date.parse(bs.period.end) > Date.now())
      if (upcoming) throw new ApiError(`Seat ${seat.label} has upcoming bookings, so it can't be removed yet.`, 409)
    }
    seat.isActive = isActive
    return seat
  }, 250)
}

export function updateRate(rateId: UUID, patch: { priceCents: Cents; startTime: TimeString; endTime: TimeString }): Promise<RoomRate> {
  return endpoint((d) => {
    requireAdmin(d)
    const rate = d.roomRates.find((r) => r.id === rateId)
    if (!rate) throw new ApiError('Rate not found.', 404, 'not_found')
    if (!Number.isInteger(patch.priceCents) || patch.priceCents < 0) throw new ApiError('Enter a valid price.', 422)
    if (!/^\d{2}:\d{2}$/.test(patch.startTime) || !/^\d{2}:\d{2}$/.test(patch.endTime)) throw new ApiError('Enter times as HH:MM.', 422)
    if (timeToMinutes(patch.endTime) <= timeToMinutes(patch.startTime)) throw new ApiError('End time must be after start time.', 422)
    Object.assign(rate, patch)
    return rate
  }, 300)
}

export function createRoom(input: {
  name: string
  capacity: number
  seatingMode: Room['seatingMode']
  dayRoomCents: Cents
  daySeatCents: Cents
  nightRoomCents: Cents
  nightSeatCents: Cents
}): Promise<RoomAdminView> {
  return endpoint((d) => {
    requireAdmin(d)
    const name = input.name.trim()
    if (!name) throw new ApiError('Give the room a name.', 422)
    if (d.rooms.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw new ApiError('A room with that name already exists.', 409)
    if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 200) throw new ApiError('Capacity must be 1–200.', 422)
    const prices = [input.dayRoomCents, input.daySeatCents, input.nightRoomCents, input.nightSeatCents]
    if (prices.some((p) => !Number.isInteger(p) || p < 0)) throw new ApiError('Enter all four prices.', 422)
    const room: Room = { id: uuid(), name, capacity: input.capacity, seatingMode: input.seatingMode, isActive: true }
    d.rooms.push(room)
    if (room.seatingMode !== 'free') {
      const prefix = name[0].toUpperCase()
      for (let i = 1; i <= room.capacity; i++) d.seats.push({ id: uuid(), roomId: room.id, label: `${prefix}${i}`, isActive: true })
    }
    const today = sgToday()
    const rate = (audience: RoomRate['audience'], startTime: string, endTime: string, priceBasis: RoomRate['priceBasis'], priceCents: Cents) =>
      d.roomRates.push({ id: uuid(), roomId: room.id, audience, dayOfWeek: null, startTime, endTime, priceBasis, priceCents, effectiveFrom: today, effectiveTo: null })
    rate('company', '08:00', '18:00', 'room_per_hour', input.dayRoomCents)
    rate('company', '08:00', '18:00', 'seat_per_hour', input.daySeatCents)
    rate('tuition_centre', '18:00', '22:00', 'room_per_hour', input.nightRoomCents)
    rate('tuition_centre', '18:00', '22:00', 'seat_per_hour', input.nightSeatCents)
    return roomAdminView(d, room)
  }, 400)
}

// ---------------------------------------------------------------------
// Pantry items + stock
// ---------------------------------------------------------------------
export function listPantryAdmin(): Promise<PantryItem[]> {
  return endpoint((d) => {
    requireAdmin(d)
    return [...d.pantryItems].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name))
  })
}

export function updatePantryItem(id: UUID, patch: Partial<Pick<PantryItem, 'name' | 'priceCents' | 'stockQty' | 'isActive'>>): Promise<PantryItem> {
  return endpoint((d) => {
    requireAdmin(d)
    const item = d.pantryItems.find((i) => i.id === id)
    if (!item) throw new ApiError('Item not found.', 404, 'not_found')
    const next = { ...item, ...patch }
    if (!next.name.trim()) throw new ApiError('Give the item a name.', 422)
    if (!Number.isInteger(next.priceCents) || next.priceCents < 0) throw new ApiError('Enter a valid price.', 422)
    if (!Number.isInteger(next.stockQty) || next.stockQty < 0) throw new ApiError("Stock can't go below 0.", 422)
    Object.assign(item, { ...next, name: next.name.trim() })
    return item
  }, 250)
}

export function createPantryItem(input: { name: string; priceCents: Cents; stockQty: number }): Promise<PantryItem> {
  return endpoint((d) => {
    requireAdmin(d)
    const name = input.name.trim()
    if (!name) throw new ApiError('Give the item a name.', 422)
    if (!Number.isInteger(input.priceCents) || input.priceCents < 0) throw new ApiError('Enter a valid price.', 422)
    if (!Number.isInteger(input.stockQty) || input.stockQty < 0) throw new ApiError('Enter a valid stock count.', 422)
    const item: PantryItem = { id: uuid(), name, sku: null, priceCents: input.priceCents, stockQty: input.stockQty, isActive: true }
    d.pantryItems.push(item)
    return item
  }, 300)
}
