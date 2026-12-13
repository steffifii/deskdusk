import { useState } from 'react'
import { useAddAgreement, useAgreements, useRemoveAgreement, useRuleTargets } from '../../api/hooks'
import type { RuleTargets } from '../../types/api'
import { Badge, Button, Card, ErrorBanner, Field, InfoBanner, LoadingBlock, PageHeader, Segmented, Sheet, inputClass } from '../../components/ui'
import { formatBps } from '../../lib/money'
import { formatDate, sgToday } from '../../lib/time'
import type { AgreementView } from '../../types/api'

const levelLabel = (a: AgreementView) => (a.level === 'centre' ? 'Centre default' : a.level === 'teacher' ? `Teacher · ${a.teacherName}` : `Class · ${a.className}`)

export default function RevenueSettingsPage() {
  const agreements = useAgreements()
  const targets = useRuleTargets()
  const remove = useRemoveAgreement()
  const [adding, setAdding] = useState<RuleTargets | null>(null)
  const today = sgToday()

  return (
    <div className="space-y-6">
      <PageHeader title="Revenue share settings" subtitle="Workspace App's % of the class income teachers report." />
      <InfoBanner>
        <p>
          <strong>Most specific rule wins:</strong> a class rule beats a teacher rule, which beats the centre default.
        </p>
        <p className="mt-1">
          A new % applies to income received <strong>from its effective date onwards</strong>. Earlier income keeps the old %, and settlements already
          created keep the % they were calculated with.
        </p>
      </InfoBanner>
      <ErrorBanner error={remove.error} />
      {agreements.isPending || targets.isPending ? (
        <LoadingBlock />
      ) : (
        targets.data?.map((centre) => {
          const rules = (agreements.data ?? []).filter((a) => a.orgId === centre.orgId)
          return (
            <Card key={centre.orgId}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">{centre.orgName}</h2>
                <Button size="md" icon="plus" onClick={() => setAdding(centre)}>
                  Change %
                </Button>
              </div>
              <ul className="divide-y divide-slate-100">
                {rules.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold">{levelLabel(r)}</p>
                      <p className="text-xs text-slate-500">
                        From {formatDate(r.effectiveFrom)}
                        {r.effectiveTo ? ` to ${formatDate(r.effectiveTo)}` : ' onwards'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {r.isCurrent ? <Badge tone="green">In effect</Badge> : r.effectiveFrom > today ? <Badge tone="amber">Upcoming</Badge> : <Badge>Ended</Badge>}
                      <span className="w-16 text-right text-lg font-bold">{formatBps(r.shareBps)}</span>
                      {r.effectiveFrom > today && (
                        <button
                          onClick={() => remove.mutate(r.id)}
                          className="min-h-10 rounded-lg px-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                          aria-label={`Remove upcoming rule ${levelLabel(r)}`}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <h3 className="mt-4 mb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">% that applies today, per class</h3>
              <ul className="space-y-1 text-sm">
                {centre.classes.map((c) => (
                  <li key={c.id} className="flex justify-between gap-2">
                    <span className="text-slate-600">
                      {c.name} <span className="text-slate-400">· {c.teacherName}</span>
                    </span>
                    <span className="font-semibold">{c.currentShareBps === null ? '—' : formatBps(c.currentShareBps)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )
        })
      )}
      <Sheet open={!!adding} onClose={() => setAdding(null)} title={`Change % · ${adding?.orgName ?? ''}`}>
        {adding && <AddRuleForm key={adding.orgId} centre={adding} onDone={() => setAdding(null)} />}
      </Sheet>
    </div>
  )
}

type Level = 'centre' | 'teacher' | 'class'

function AddRuleForm({ centre, onDone }: { centre: RuleTargets; onDone: () => void }) {
  const add = useAddAgreement()
  const [level, setLevel] = useState<Level>('centre')
  const [teacherUserId, setTeacherUserId] = useState(centre.teachers[0]?.userId ?? '')
  const [classId, setClassId] = useState(centre.classes[0]?.id ?? '')
  // start at the centre's current %, not a fixed 20%
  const [percent, setPercent] = useState(centre.centreShareBps === null ? '20' : String(centre.centreShareBps / 100))
  const [from, setFrom] = useState(sgToday())
  const pct = Number(percent)
  const valid = percent.trim() !== '' && /^\d{1,3}(\.\d{1,2})?$/.test(percent.trim()) && pct >= 0 && pct <= 100 && !!from

  const submit = async () => {
    await add.mutateAsync({
      orgId: centre.orgId,
      teacherUserId: level === 'teacher' ? teacherUserId : null,
      classId: level === 'class' ? classId : null,
      shareBps: Math.round(pct * 100),
      effectiveFrom: from,
    })
    onDone()
  }

  return (
    <div className="space-y-4">
      <div>
        <span className="mb-1.5 block text-sm font-semibold text-slate-700">Applies to</span>
        <Segmented<Level>
          value={level}
          onChange={setLevel}
          options={[
            { value: 'centre', label: 'Whole centre' },
            { value: 'teacher', label: 'One teacher', disabled: centre.teachers.length === 0 },
            { value: 'class', label: 'One class', disabled: centre.classes.length === 0 },
          ]}
        />
      </div>
      {level === 'teacher' && (
        <Field label="Teacher">
          <select className={inputClass} value={teacherUserId} onChange={(e) => setTeacherUserId(e.target.value)}>
            {centre.teachers.map((t) => (
              <option key={t.userId} value={t.userId}>
                {t.fullName}
              </option>
            ))}
          </select>
        </Field>
      )}
      {level === 'class' && (
        <Field label="Class">
          <select className={inputClass} value={classId} onChange={(e) => setClassId(e.target.value)}>
            {centre.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.teacherName}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Share (%)">
          <input className={inputClass} inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} />
        </Field>
        <Field label="Effective from">
          <input type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
      </div>
      {from < sgToday() && (
        <InfoBanner tone="amber">This date is in the past: income since then that hasn't been settled will use the new %. Settled months don't change.</InfoBanner>
      )}
      <ErrorBanner error={add.error} />
      <Button className="w-full" disabled={!valid} loading={add.isPending} onClick={submit}>
        Save {valid ? `${pct}%` : ''} from {formatDate(from)}
      </Button>
    </div>
  )
}
