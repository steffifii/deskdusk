// Teacher endpoints — everything is scoped to ONE tuition centre (orgId).
// Real backend: GET /centres/:orgId/my/classes, /my/sessions, POST /my/sessions,
// PUT /sessions/:id/attendance, POST /my/income, GET /my/income, GET /my/revenue-share
import type { Cents, ClassIncome, DateString, UUID } from '../types'
import type { BookingRequest, ClassView, IncomeView, RevenueMonthRow, SessionView } from '../types/api'
import { formatMonth, sgParts, sgTimestamp, sgToday } from '../lib/time'
import type { MockDb } from './mock/db'
import { bookRoom } from './mock/bookingTx'
import { revenueRows } from './mock/revenue'
import { ApiError, endpoint, nowIso, requireMembership, requireUser, uuid } from './mock/util'
import { classView, liveSessions, sessionView } from './mock/views'

function myClasses(d: MockDb, orgId: UUID) {
  const user = requireUser(d)
  requireMembership(d, user.id, orgId, ['teacher'])
  return { user, classes: d.classes.filter((c) => c.orgId === orgId && c.teacherUserId === user.id && c.isActive) }
}

function myClass(d: MockDb, orgId: UUID, classId: UUID) {
  const { user, classes } = myClasses(d, orgId)
  const cls = classes.find((c) => c.id === classId)
  if (!cls) throw new ApiError('That class is not yours at this centre.', 403, 'forbidden')
  return { user, cls }
}

export function listMyClasses(orgId: UUID): Promise<ClassView[]> {
  return endpoint((d) => myClasses(d, orgId).classes.map((c) => classView(d, c)))
}

export function listMySessions(orgId: UUID): Promise<SessionView[]> {
  return endpoint((d) =>
    myClasses(d, orgId)
      .classes.flatMap((c) => liveSessions(d, c.id).map((x) => sessionView(d, x.session)))
      .sort((a, b) => Date.parse(a.booking.period.start) - Date.parse(b.booking.period.start)),
  )
}

/** Book a room for a class session (night rates, paid from the teacher's wallet). */
export function bookClassSession(req: BookingRequest & { classId: UUID }): Promise<SessionView> {
  return endpoint((d) => {
    const { user, cls } = myClass(d, req.orgId, req.classId)
    const { classId: _c, ...bookingReq } = req
    void _c
    const booking = bookRoom(d, user, bookingReq, `Room for ${cls.name}`)
    const session = { id: uuid(), classId: cls.id, bookingId: booking.id, status: 'scheduled' as const }
    d.classSessions.push(session)
    return sessionView(d, session)
  }, 500)
}

export function saveAttendance(orgId: UUID, sessionId: UUID, entries: { studentId: UUID; present: boolean }[]): Promise<SessionView> {
  return endpoint((d) => {
    const session = d.classSessions.find((s) => s.id === sessionId)
    if (!session) throw new ApiError('Session not found.', 404, 'not_found')
    myClass(d, orgId, session.classId)
    const booking = d.bookings.find((b) => b.id === session.bookingId)!
    if (session.status === 'cancelled' || booking.status === 'cancelled') throw new ApiError('This session was cancelled.', 409)
    if (Date.parse(booking.period.start) > Date.now()) throw new ApiError("You can take attendance once the class has started.", 409)
    const enrolled = new Set(
      d.classEnrolments.filter((e) => e.classId === session.classId && e.status === 'active').map((e) => e.studentId),
    )
    for (const e of entries) {
      if (!enrolled.has(e.studentId)) throw new ApiError('A student is not in this class.', 422)
      const row = d.sessionAttendance.find((a) => a.sessionId === sessionId && a.studentId === e.studentId)
      if (row) row.present = e.present
      else d.sessionAttendance.push({ sessionId, studentId: e.studentId, present: e.present })
    }
    session.status = 'held'
    return sessionView(d, session)
  }, 400)
}

export function reportIncome(input: {
  orgId: UUID
  classId: UUID
  amountCents: Cents
  receivedOn: DateString
  studentId?: UUID | null
  sessionId?: UUID | null
}): Promise<ClassIncome> {
  return endpoint((d) => {
    const { user, cls } = myClass(d, input.orgId, input.classId)
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new ApiError('Enter an amount above S$0.', 422)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn)) throw new ApiError('Pick the date you were paid.', 422)
    if (input.receivedOn > sgToday()) throw new ApiError("The date can't be in the future.", 422)
    // a settled month is final: income added to it would never be charged
    const month = input.receivedOn.slice(0, 7)
    if (d.revenueShareSettlements.some((s) => s.classId === cls.id && s.periodStart === `${month}-01`)) {
      throw new ApiError(
        `${formatMonth(month)} is already settled for this class. Please report this payment in the current month, using today's date.`,
        409,
        'month_settled',
      )
    }
    if (input.studentId && !d.classEnrolments.some((e) => e.classId === cls.id && e.studentId === input.studentId)) {
      throw new ApiError('That student is not in this class.', 422)
    }
    if (input.sessionId && !d.classSessions.some((s) => s.id === input.sessionId && s.classId === cls.id)) {
      throw new ApiError('That session is not part of this class.', 422)
    }
    const now = sgParts(nowIso())
    const row: ClassIncome = {
      id: uuid(),
      classId: cls.id,
      sessionId: input.sessionId ?? null,
      studentId: input.studentId ?? null,
      amountCents: input.amountCents,
      source: 'reported',
      reportedByUserId: user.id,
      receivedAt: sgTimestamp(input.receivedOn, input.receivedOn === now.date ? now.time : '12:00'),
      voidedAt: null,
      voidedByUserId: null,
    }
    d.classIncome.push(row)
    return row
  }, 400)
}

export function listMyIncome(orgId: UUID): Promise<IncomeView[]> {
  return endpoint((d) => {
    const { classes } = myClasses(d, orgId)
    const ids = new Set(classes.map((c) => c.id))
    return d.classIncome
      .filter((i) => ids.has(i.classId))
      .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
      .map((i) => ({
        ...i,
        className: classes.find((c) => c.id === i.classId)!.name,
        studentName: d.students.find((s) => s.id === i.studentId)?.fullName ?? null,
      }))
  })
}

/** Revenue share owed per month for my classes at this centre. */
export function getMyRevenueShare(orgId: UUID): Promise<RevenueMonthRow[]> {
  return endpoint((d) => revenueRows(d, myClasses(d, orgId).classes))
}
