// Builds the view objects endpoints return (joins across mock tables).
import type { Booking, Class, ClassSession, UUID, WalletTransaction } from '../../types'
import type { BookingView, ClassView, OrgBookingView, SessionView, TransactionView } from '../../types/api'
import { sgToday } from '../../lib/time'
import type { MockDb } from './db'
import { isActiveBooking } from './rules'
import { resolveAgreement } from './revenue'

export function userName(d: MockDb, id: UUID | null): string {
  return (id && d.users.find((u) => u.id === id)?.fullName) || 'Unknown'
}

export function orgName(d: MockDb, id: UUID): string {
  return d.organisations.find((o) => o.id === id)?.name ?? ''
}

export function bookingView(d: MockDb, b: Booking): BookingView {
  const seatLabels = d.bookingSeats
    .filter((s) => s.bookingId === b.id)
    .map((s) => d.seats.find((x) => x.id === s.seatId)?.label ?? '?')
    .sort((a, z) => a.localeCompare(z, undefined, { numeric: true }))
  const refundRequest =
    d.refundRequests
      .filter((r) => r.bookingId === b.id)
      .sort((a, z) => Date.parse(z.createdAt) - Date.parse(a.createdAt))[0] ?? null
  return {
    ...b,
    room: d.rooms.find((r) => r.id === b.roomId)!,
    orgName: orgName(d, b.orgId),
    orgType: d.organisations.find((o) => o.id === b.orgId)?.orgType ?? 'company',
    seatLabels,
    refundRequest,
    paidFrom: d.wallets.find((w) => w.id === b.paidFromWalletId)?.orgId ? 'company' : 'own',
  }
}

/** Ledger row + which wallet it belongs to, seen by `viewerId`. */
export function transactionView(d: MockDb, t: WalletTransaction, viewerId: UUID): TransactionView {
  const w = d.wallets.find((x) => x.id === t.walletId)
  return {
    ...t,
    walletName: w?.orgId ? `${orgName(d, w.orgId)} company wallet` : w?.userId === viewerId ? 'My wallet' : `${userName(d, w?.userId ?? null)}'s wallet`,
    ownWallet: w?.userId === viewerId,
    byName: w?.orgId && t.createdByUserId ? userName(d, t.createdByUserId) : null,
  }
}

export function orgBookingView(d: MockDb, b: Booking): OrgBookingView {
  return { ...bookingView(d, b), bookedByName: userName(d, b.bookedByUserId) }
}

export function enrolledStudents(d: MockDb, classId: UUID) {
  return d.classEnrolments
    .filter((e) => e.classId === classId && e.status === 'active')
    .map((e) => d.students.find((s) => s.id === e.studentId)!)
    .filter(Boolean)
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
}

/** Sessions whose booking hasn't been cancelled. */
export function liveSessions(d: MockDb, classId: UUID) {
  return d.classSessions
    .filter((s) => s.classId === classId && s.status !== 'cancelled')
    .map((s) => ({ session: s, booking: d.bookings.find((b) => b.id === s.bookingId)! }))
    .filter((x) => x.booking && x.booking.status !== 'cancelled')
    .sort((a, b) => Date.parse(a.booking.period.start) - Date.parse(b.booking.period.start))
}

export function classView(d: MockDb, c: Class): ClassView {
  const upcoming = liveSessions(d, c.id).filter((x) => Date.parse(x.booking.period.end) > Date.now() && isActiveBooking(x.booking))
  const next = upcoming[0]
  const rule = resolveAgreement(d, c, sgToday())
  return {
    ...c,
    teacherName: userName(d, c.teacherUserId),
    orgName: orgName(d, c.orgId),
    students: enrolledStudents(d, c.id),
    upcomingSessionCount: upcoming.length,
    nextSession: next ? { period: next.booking.period, roomName: d.rooms.find((r) => r.id === next.booking.roomId)?.name ?? '' } : null,
    currentShareBps: rule?.shareBps ?? null,
  }
}

export function sessionView(d: MockDb, s: ClassSession): SessionView {
  const c = d.classes.find((x) => x.id === s.classId)!
  return {
    session: s,
    classId: c.id,
    className: c.name,
    classFormat: c.classFormat,
    booking: bookingView(d, d.bookings.find((b) => b.id === s.bookingId)!),
    students: enrolledStudents(d, c.id),
    attendance: d.sessionAttendance.filter((a) => a.sessionId === s.id),
  }
}
