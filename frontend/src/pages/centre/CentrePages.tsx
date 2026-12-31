import { useState } from 'react'
import { useCentreOverview } from '../../api/hooks'
import { SERVER } from '../../api/mode'
import { Money } from '../../components/Money'
import { Greeting, RevenueTable, StatTile } from '../../components/shared'
import { Badge, Button, Card, EmptyState, LoadingBlock, PageHeader, SectionTitle, Sheet } from '../../components/ui'
import { formatBps } from '../../lib/money'
import { formatDate, formatRange, friendlyDate, sgToday } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import { feeLabel } from '../teacher/ClassesPage'
import type { CentreStudentView, ClassView } from '../../types/api'
import { useBase } from '../employee/useBase'
import { ClassForm, StudentForm } from './forms'

function useOverview() {
  const ctx = useActiveContext()
  return useCentreOverview(ctx.orgId!)
}

export function CentreHomePage() {
  const base = useBase()
  const o = useOverview()
  const month = sgToday().slice(0, 7)
  const thisMonth = (o.data?.revenue ?? []).filter((r) => r.month === month)
  const owed = (o.data?.revenue ?? []).filter((r) => r.status !== 'paid').reduce((n, r) => n + r.shareAmountCents, 0)
  return (
    <div className="space-y-8">
      <Greeting>Your centre at a glance.</Greeting>
      {o.isPending || !o.data ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile icon="user" label="Teachers" value={o.data.teachers.length} to={`${base}/teachers`} />
            <StatTile icon="book" label="Classes" value={o.data.classes.length} to={`${base}/classes`} />
            <StatTile icon="users" label="Students" value={o.data.students.filter((s) => s.isActive).length} to={`${base}/students`} />
            <StatTile icon="cash" label="Income this month" value={<Money cents={thisMonth.reduce((n, r) => n + r.grossIncomeCents, 0)} />} tone="green" />
          </div>

          <section>
            <SectionTitle>Revenue share rules</SectionTitle>
            <Card>
              <p className="text-sm text-slate-500">Set by DeskDusk. The most specific rule wins: class, then teacher, then the centre default.</p>
              <ul className="mt-3 divide-y divide-slate-200">
                {o.data.rules
                  .filter((r) => r.isCurrent || r.effectiveFrom > sgToday())
                  .map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="font-semibold">{r.level === 'centre' ? 'Centre default' : r.level === 'teacher' ? `Teacher: ${r.teacherName}` : `Class: ${r.className}`}</p>
                        <p className="text-xs text-slate-500">
                          {r.isCurrent ? 'Since' : 'Starts'} {formatDate(r.effectiveFrom)}
                          {r.effectiveTo && ` · until ${formatDate(r.effectiveTo)}`}
                        </p>
                      </div>
                      <Badge tone={r.isCurrent ? 'green' : 'amber'}>{formatBps(r.shareBps)}</Badge>
                    </li>
                  ))}
              </ul>
            </Card>
          </section>

          <section>
            <SectionTitle>
              Revenue share · <Money cents={owed} /> not yet paid
            </SectionTitle>
            <RevenueTable rows={o.data.revenue} showTeacher />
          </section>
        </>
      )}
    </div>
  )
}

export function CentreTeachersPage() {
  const o = useOverview()
  return (
    <div>
      <PageHeader title="Teachers" subtitle={o.data?.orgName} />
      {!o.data ? (
        <LoadingBlock />
      ) : o.data.teachers.length === 0 ? (
        <EmptyState icon="user" title="No teachers yet" />
      ) : (
        <ul className="space-y-3">
          {o.data.teachers.map((t) => (
            <li key={t.userId} className="flex items-center gap-3 rounded-xl surface p-4 ">
              <span className="grid size-11 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">
                {t.fullName.split(' ').map((p) => p[0]).join('')}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{t.fullName}</p>
                <p className="break-words text-sm text-slate-500">
                  {t.email}
                  {t.phone && ` · ${t.phone}`}
                </p>
                <p className="text-sm text-slate-500">
                  {t.classCount} class{t.classCount === 1 ? '' : 'es'} · {t.studentCount} student{t.studentCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="text-right text-sm">
                <Money cents={t.monthIncomeCents} className="block font-bold" />
                <span className="text-slate-500">this month</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function CentreClassesPage() {
  const o = useOverview()
  const [editing, setEditing] = useState<ClassView | 'new' | null>(null)
  return (
    <div>
      <PageHeader title="Classes" subtitle={o.data?.orgName} />
      {SERVER && o.data && (
        <Button className="mb-4" icon="plus" onClick={() => setEditing('new')} disabled={o.data.teachers.length === 0}>
          Add a class
        </Button>
      )}
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a class' : 'Edit class'}>
        {editing && o.data && <ClassForm key={editing === 'new' ? 'new' : editing.id} cls={editing === 'new' ? null : editing} centre={o.data} onDone={() => setEditing(null)} />}
      </Sheet>
      {!o.data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-3">
          {o.data.classes.map((c) => (
            <Card key={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold">{c.name}</h2>
                  <p className="text-sm text-slate-500">
                    {c.teacherName} · <Money cents={c.feeCents} /> {feeLabel[c.feeModel]}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Badge tone={c.classFormat === 'group' ? 'violet' : 'brand'}>{c.classFormat === 'group' ? 'Group' : 'One-to-one'}</Badge>
                  {c.currentShareBps !== null && <Badge>Share {formatBps(c.currentShareBps)}</Badge>}
                </div>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                {c.students.map((s) => s.fullName).join(', ') || 'No students'}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {c.nextSession ? `Next: ${friendlyDate(c.nextSession.period.start)}, ${formatRange(c.nextSession.period)} · ${c.nextSession.roomName}` : 'No upcoming sessions'}
              </p>
              {SERVER && (
                <Button size="md" variant="secondary" className="mt-3" icon="edit" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                  Edit
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

export function CentreStudentsPage() {
  const o = useOverview()
  const [editing, setEditing] = useState<CentreStudentView | 'new' | null>(null)
  return (
    <div>
      <PageHeader title="Students" subtitle={o.data?.orgName} />
      {SERVER && (
        <Button className="mb-4" icon="plus" onClick={() => setEditing('new')}>
          Add a student
        </Button>
      )}
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a student' : 'Edit student'}>
        {editing && <StudentForm key={editing === 'new' ? 'new' : editing.id} student={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Sheet>
      {!o.data ? (
        <LoadingBlock />
      ) : (
        <ul className="divide-y divide-slate-200 rounded-xl surface px-4 ">
          {o.data.students.map((s) => (
            <li key={s.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{s.fullName}</p>
                <span className="flex items-center gap-2">
                  {!s.isActive && <Badge>Left</Badge>}
                  {s.userId && <Badge tone="green">Has app login</Badge>}
                  {SERVER && (
                    <Button size="md" variant="ghost" onClick={() => setEditing(s)} aria-label={`Edit ${s.fullName}`}>
                      Edit
                    </Button>
                  )}
                </span>
              </div>
              <p className="text-sm text-slate-500">{s.classNames.join(', ') || 'Not in a class'}</p>
              {s.guardianName && (
                <p className="text-xs text-slate-500">
                  Guardian: {s.guardianName} · {s.guardianPhone}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
