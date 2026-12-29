import { useState } from 'react'
import { useMyClasses, useMyIncome, useMyRevenueShare, useReportIncome, useVoidIncome } from '../../api/hooks'
import { SERVER } from '../../api/mode'
import { Money } from '../../components/Money'
import { RevenueTable } from '../../components/shared'
import { Button, EmptyState, ErrorBanner, Field, InfoBanner, LoadingBlock, PageHeader, SectionTitle, Sheet, inputClass } from '../../components/ui'
import { formatCents, parseDollarsToCents } from '../../lib/money'
import { formatDate, sgParts, sgToday } from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import type { ClassView, IncomeView } from '../../types/api'

export default function IncomePage() {
  const ctx = useActiveContext()
  const orgId = ctx.orgId!
  const income = useMyIncome(orgId)
  const revenue = useMyRevenueShare(orgId)
  const classes = useMyClasses(orgId)
  const [reporting, setReporting] = useState(false)
  const [removing, setRemoving] = useState<IncomeView | null>(null)
  const remove = useVoidIncome()

  return (
    <div className="space-y-8">
      <div>
        <PageHeader title="Income & revenue share" subtitle={`Fees your students at ${ctx.orgName} paid you, and DeskDusk's share.`} />
        <InfoBanner>
          Students pay you directly, outside the app. Report what you received here; DeskDusk's share is worked out per class, using the % in effect on
          the day you were paid.
        </InfoBanner>
        <Button className="mt-4 w-full sm:w-auto" icon="plus" onClick={() => setReporting(true)} disabled={!classes.data?.length}>
          Report income
        </Button>
      </div>

      <section>
        <SectionTitle>Revenue share owed per month</SectionTitle>
        {revenue.isPending ? <LoadingBlock /> : <RevenueTable rows={revenue.data ?? []} />}
      </section>

      <section>
        <SectionTitle>Reported income</SectionTitle>
        {income.isPending ? (
          <LoadingBlock />
        ) : income.data?.length === 0 ? (
          <EmptyState icon="cash" title="No income reported yet" />
        ) : (
          <ul className="divide-y divide-slate-200 rounded-xl surface px-4 ">
            {income.data?.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{i.className}</p>
                  <p className="text-xs text-slate-500">
                    {formatDate(sgParts(i.receivedAt).date)}
                    {i.studentName ? ` · ${i.studentName}` : ' · whole class'}
                  </p>
                </div>
                {i.voidedAt ? (
                  <span className="text-right text-sm text-slate-500">
                    <Money cents={i.amountCents} className="block line-through" /> Removed
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    <Money cents={i.amountCents} className="font-bold text-emerald-700" />
                    {SERVER && (
                      <Button size="md" variant="ghost" onClick={() => setRemoving(i)} aria-label={`Remove ${formatCents(i.amountCents)} for ${i.className}`}>
                        Remove
                      </Button>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Sheet open={!!removing} onClose={() => setRemoving(null)} title="Remove this entry?">
        {removing && (
          <div className="space-y-4">
            <p className="text-slate-600">
              <Money cents={removing.amountCents} className="font-semibold" /> for {removing.className}, {formatDate(sgParts(removing.receivedAt).date)}. It stays in
              your list as removed and no longer counts. To correct it, report the right amount afterwards.
            </p>
            <ErrorBanner error={remove.error} />
            <Button
              className="w-full"
              variant="danger"
              loading={remove.isPending}
              onClick={async () => {
                await remove.mutateAsync({ orgId, incomeId: removing.id })
                setRemoving(null)
              }}
            >
              Remove entry
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet open={reporting} onClose={() => setReporting(false)} title="Report income">
        {reporting && classes.data && <ReportForm classes={classes.data} onDone={() => setReporting(false)} />}
      </Sheet>
    </div>
  )
}

function ReportForm({ classes, onDone }: { classes: ClassView[]; onDone: () => void }) {
  const ctx = useActiveContext()
  const report = useReportIncome()
  const [classId, setClassId] = useState(classes[0].id)
  const [studentId, setStudentId] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(sgToday())
  const cls = classes.find((c) => c.id === classId)!
  const cents = parseDollarsToCents(amount)

  const submit = async () => {
    if (!cents) return
    await report.mutateAsync({ orgId: ctx.orgId!, classId, amountCents: cents, receivedOn: date, studentId: studentId || null })
    onDone()
  }

  return (
    <div className="space-y-4">
      <Field label="Class">
        <select
          className={inputClass}
          value={classId}
          onChange={(e) => {
            setClassId(e.target.value)
            setStudentId('')
          }}
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Paid by" hint={`Usual fee: ${formatCents(cls.feeCents)} per student`}>
        <select className={inputClass} value={studentId} onChange={(e) => setStudentId(e.target.value)}>
          <option value="">Several students / whole class</option>
          {cls.students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (S$)">
          <input className={inputClass} inputMode="decimal" placeholder={(cls.feeCents / 100).toFixed(2)} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Date received">
          <input type="date" className={inputClass} max={sgToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <ErrorBanner error={report.error} />
      <Button className="w-full" disabled={!cents} loading={report.isPending} onClick={submit}>
        Report {cents ? formatCents(cents) : 'income'}
      </Button>
    </div>
  )
}
