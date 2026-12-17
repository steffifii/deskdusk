import { useState, type ReactNode } from 'react'
import { useTimetable } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { Badge, EmptyState, LoadingBlock, PageHeader, Sheet } from '../../components/ui'
import { formatRange, friendlyDate } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import type { StudentClassView } from '../../types/api'

export default function StudentClassesPage() {
  const ctx = useActiveContext()
  const tt = useTimetable(ctx.orgId!)
  const [open, setOpen] = useState<StudentClassView | null>(null)
  return (
    <div>
      <PageHeader title="My classes" subtitle={`At ${ctx.orgName}. Tap a class for details.`} />
      {tt.isPending ? (
        <LoadingBlock />
      ) : tt.data?.classes.length === 0 ? (
        <EmptyState icon="book" title="You're not in any classes yet" />
      ) : (
        <ul className="space-y-3">
          {tt.data?.classes.map((c) => (
            <li key={c.classId}>
              <button onClick={() => setOpen(c)} className="flex w-full items-center gap-3 rounded-2xl glass p-4 text-left shadow-glass inset-shadow-glass ring-1 ring-sky-200/70 hover:ring-brand-200">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon name="book" className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{c.className}</span>
                  <span className="block text-sm text-slate-500">
                    {c.teacherName}
                    {c.nextSession && ` · next ${friendlyDate(c.nextSession.period.start)} in ${c.nextSession.roomName}`}
                  </span>
                </span>
                <Icon name="chevronRight" className="text-slate-400" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.className ?? ''}>
        {open && (
          <dl className="space-y-3">
            <Detail label="Subject">{open.subject ?? '—'}</Detail>
            <Detail label="Teacher">{open.teacherName}</Detail>
            <Detail label="Format">
              <Badge tone={open.classFormat === 'group' ? 'violet' : 'brand'}>{open.classFormat === 'group' ? `Group · ${open.classmates + 1} students` : 'One-to-one'}</Badge>
            </Detail>
            <Detail label="Next class">
              {open.nextSession ? `${friendlyDate(open.nextSession.period.start)}, ${formatRange(open.nextSession.period)}` : 'Not scheduled yet'}
            </Detail>
            <Detail label="Room">{open.nextSession?.roomName ?? '—'}</Detail>
          </dl>
        )}
      </Sheet>
    </div>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  )
}
