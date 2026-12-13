// Student endpoint. Real backend: GET /centres/:orgId/my/timetable. No payments for students.
import type { UUID } from '../types'
import type { StudentClassView, StudentSessionView, StudentTimetable } from '../types/api'
import { addDays, sgToday, sgTimestamp } from '../lib/time'
import { ApiError, endpoint, requireMembership, requireUser } from './mock/util'
import { liveSessions, userName } from './mock/views'

export function getMyTimetable(orgId: UUID): Promise<StudentTimetable> {
  return endpoint((d) => {
    const user = requireUser(d)
    requireMembership(d, user.id, orgId, ['student'])
    const student = d.students.find((s) => s.userId === user.id && s.orgId === orgId)
    if (!student) throw new ApiError('No student record at this centre.', 404, 'not_found')

    const classIds = d.classEnrolments.filter((e) => e.studentId === student.id && e.status === 'active').map((e) => e.classId)
    const classes = d.classes.filter((c) => classIds.includes(c.id) && c.isActive)
    const from = Date.parse(sgTimestamp(addDays(sgToday(), -14), '00:00'))

    const sessions: StudentSessionView[] = classes
      .flatMap((c) =>
        liveSessions(d, c.id).map(({ session, booking }) => ({
          sessionId: session.id,
          classId: c.id,
          className: c.name,
          subject: c.subject,
          teacherName: userName(d, c.teacherUserId),
          roomName: d.rooms.find((r) => r.id === booking.roomId)?.name ?? '',
          period: booking.period,
          status: session.status,
          present: d.sessionAttendance.find((a) => a.sessionId === session.id && a.studentId === student.id)?.present ?? null,
        })),
      )
      .filter((s) => Date.parse(s.period.end) >= from)
      .sort((a, b) => Date.parse(a.period.start) - Date.parse(b.period.start))

    const classViews: StudentClassView[] = classes.map((c) => ({
      classId: c.id,
      className: c.name,
      subject: c.subject,
      classFormat: c.classFormat,
      teacherName: userName(d, c.teacherUserId),
      classmates: d.classEnrolments.filter((e) => e.classId === c.id && e.status === 'active' && e.studentId !== student.id).length,
      nextSession: sessions.find((s) => s.classId === c.id && Date.parse(s.period.end) > Date.now()) ?? null,
    }))
    return { student, classes: classViews, sessions }
  })
}
