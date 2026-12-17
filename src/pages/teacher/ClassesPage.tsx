import { useState } from 'react'
import { Link } from 'react-router'
import { useMyClasses, useMySessions } from '../../api/hooks'
import { Money } from '../../components/Money'
import { Badge, Card, EmptyState, LoadingBlock, PageHeader } from '../../components/ui'
import { formatBps } from '../../lib/money'
import { formatRange, friendlyDate } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import type { ClassView, SessionView } from '../../types/api'
import { useBase } from '../employee/useBase'
import { AttendanceSheet, canTakeAttendance } from './AttendanceSheet'

export const feeLabel: Record<ClassView['feeModel'], string> = { per_session: 'per session', monthly: 'per month', per_term: 'per term' }

export default function ClassesPage() {
  const ctx = useActiveContext()
  const base = useBase()
  const classes = useMyClasses(ctx.orgId!)
  const sessions = useMySessions(ctx.orgId!)
  const [attending, setAttending] = useState<SessionView | null>(null)

  return (
    <div>
      <PageHeader title="My classes" subtitle={`Classes you teach at ${ctx.orgName}.`} />
      {classes.isPending ? (
        <LoadingBlock />
      ) : classes.data?.length === 0 ? (
        <EmptyState icon="book" title="No classes at this centre" />
      ) : (
        <div className="space-y-4">
          {classes.data?.map((c) => {
            const list = (sessions.data ?? []).filter((s) => s.classId === c.id)
            return (
              <Card key={c.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold">{c.name}</h2>
                    <p className="text-sm text-slate-500">
                      {c.subject} · <Money cents={c.feeCents} /> {feeLabel[c.feeModel]} per student
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={c.classFormat === 'group' ? 'violet' : 'brand'}>{c.classFormat === 'group' ? 'Group' : 'One-to-one'}</Badge>
                    {c.currentShareBps !== null && <Badge>Share {formatBps(c.currentShareBps)}</Badge>}
                  </div>
                </div>

                <h3 className="mt-4 mb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">Students ({c.students.length})</h3>
                <ul className="flex flex-wrap gap-2">
                  {c.students.map((s) => (
                    <li key={s.id} className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium" title={s.guardianName ? `Guardian: ${s.guardianName} ${s.guardianPhone ?? ''}` : undefined}>
                      {s.fullName}
                    </li>
                  ))}
                </ul>

                <h3 className="mt-4 mb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">Sessions</h3>
                {list.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    None yet.{' '}
                    <Link to={`${base}/book`} className="font-semibold text-brand-700">
                      Book a room
                    </Link>
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {list.map((s) => {
                      const presentCount = s.attendance.filter((a) => a.present).length
                      return (
                        <li key={s.session.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                          <div>
                            <p className="font-semibold">
                              {friendlyDate(s.booking.period.start)} · {formatRange(s.booking.period)}
                            </p>
                            <p className="text-sm text-slate-500">{s.booking.room.name}</p>
                          </div>
                          {s.session.status === 'held' ? (
                            <button onClick={() => setAttending(s)} className="min-h-10 rounded-lg px-2 text-sm">
                              <Badge tone="green">
                                {presentCount}/{s.students.length} present
                              </Badge>
                            </button>
                          ) : canTakeAttendance(s) ? (
                            <button onClick={() => setAttending(s)} className="min-h-10 rounded-full btn-gloss px-4 text-sm font-semibold text-white shadow-brand inset-shadow-gloss active:inset-shadow-pressed">
                              Take attendance
                            </button>
                          ) : (
                            <Badge>Scheduled</Badge>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Card>
            )
          })}
        </div>
      )}
      <AttendanceSheet session={attending} onClose={() => setAttending(null)} />
    </div>
  )
}
