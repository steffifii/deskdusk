// Centre admin endpoint. Real backend: GET /centres/:orgId/overview
import type { UUID } from '../types'
import type { CentreOverview } from '../types/api'
import { sgToday } from '../lib/time'
import { monthOf, revenueRows } from './mock/revenue'
import { endpoint, requireMembership, requireUser } from './mock/util'
import { agreementView } from './admin'
import { classView, orgName } from './mock/views'

export function getCentreOverview(orgId: UUID): Promise<CentreOverview> {
  return endpoint((d) => {
    const user = requireUser(d)
    requireMembership(d, user.id, orgId, ['centre_admin'])
    const month = sgToday().slice(0, 7)
    const classes = d.classes.filter((c) => c.orgId === orgId && c.isActive)
    const teacherRole = d.roles.find((r) => r.code === 'teacher')!.id
    const teachers = d.orgMemberships
      .filter((m) => m.orgId === orgId && m.roleId === teacherRole && m.isActive)
      .map((m) => {
        const u = d.users.find((x) => x.id === m.userId)!
        const mine = classes.filter((c) => c.teacherUserId === u.id)
        const studentIds = new Set(d.classEnrolments.filter((e) => mine.some((c) => c.id === e.classId) && e.status === 'active').map((e) => e.studentId))
        return {
          userId: u.id,
          fullName: u.fullName,
          email: u.email,
          phone: u.phone,
          classCount: mine.length,
          studentCount: studentIds.size,
          monthIncomeCents: d.classIncome
            .filter((i) => mine.some((c) => c.id === i.classId) && monthOf(i.receivedAt) === month)
            .reduce((n, i) => n + i.amountCents, 0),
        }
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
    const students = d.students
      .filter((s) => s.orgId === orgId)
      .map((s) => ({
        ...s,
        classNames: d.classEnrolments
          .filter((e) => e.studentId === s.id && e.status === 'active')
          .map((e) => classes.find((c) => c.id === e.classId)?.name)
          .filter((n): n is string => !!n),
      }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
    return {
      orgName: orgName(d, orgId),
      teachers,
      classes: classes.map((c) => classView(d, c)),
      students,
      revenue: revenueRows(d, classes),
      rules: d.revenueShareAgreements.filter((a) => a.orgId === orgId).map((a) => agreementView(d, a)),
    }
  })
}
