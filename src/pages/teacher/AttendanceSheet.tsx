import { useState } from 'react'
import { useSaveAttendance } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { Button, ErrorBanner, Sheet, cx } from '../../components/ui'
import { formatRange, friendlyDate } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import type { SessionView } from '../../types/api'

export function AttendanceSheet({ session, onClose }: { session: SessionView | null; onClose: () => void }) {
  return (
    <Sheet open={!!session} onClose={onClose} title="Take attendance">
      {session && <AttendanceForm key={session.session.id} session={session} onDone={onClose} />}
    </Sheet>
  )
}

function AttendanceForm({ session, onDone }: { session: SessionView; onDone: () => void }) {
  const ctx = useActiveContext()
  const save = useSaveAttendance()
  const [present, setPresent] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(session.students.map((s) => [s.id, session.attendance.find((a) => a.studentId === s.id)?.present ?? true])),
  )
  const count = Object.values(present).filter(Boolean).length

  const submit = async () => {
    await save.mutateAsync({
      orgId: ctx.orgId!,
      sessionId: session.session.id,
      entries: session.students.map((s) => ({ studentId: s.id, present: present[s.id] })),
    })
    onDone()
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <p className="font-bold">{session.className}</p>
        <p className="text-slate-600">
          {friendlyDate(session.booking.period.start)} · {formatRange(session.booking.period)} · {session.booking.room.name}
        </p>
      </div>
      <ul className="space-y-2">
        {session.students.map((s) => {
          const here = present[s.id]
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setPresent((p) => ({ ...p, [s.id]: !p[s.id] }))}
                aria-pressed={here}
                className={cx(
                  'flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left ring-1 transition',
                  here ? 'bg-emerald-50 ring-emerald-300' : 'bg-white/80 ring-slate-200',
                )}
              >
                <span className={cx('grid size-8 place-items-center rounded-full', here ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500')}>
                  <Icon name={here ? 'check' : 'x'} className="size-4" />
                </span>
                <span className="flex-1 font-semibold">{s.fullName}</span>
                <span className={cx('text-sm font-semibold', here ? 'text-emerald-700' : 'text-slate-500')}>{here ? 'Present' : 'Absent'}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <ErrorBanner error={save.error} />
      <Button className="w-full" loading={save.isPending} onClick={submit} icon="checklist">
        Save · {count} of {session.students.length} present
      </Button>
    </div>
  )
}

/** Sessions that have started and still need (or can update) attendance. */
export function canTakeAttendance(s: SessionView): boolean {
  return Date.parse(s.booking.period.start) <= Date.now() && s.session.status !== 'cancelled' && s.booking.status !== 'cancelled'
}
