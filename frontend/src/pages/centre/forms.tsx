import { useState } from 'react'
import { useSaveClass, useSaveStudent } from '../../api/hooks'
import { Button, ErrorBanner, Field, Segmented, inputClass } from '../../components/ui'
import { parseDollarsToCents } from '../../lib/money'
import { useActiveContext } from '../../session/SessionContext'
import type { CentreOverview, CentreStudentView, ClassView } from '../../types/api'

export function StudentForm({ student, onDone }: { student: CentreStudentView | null; onDone: () => void }) {
  const { orgId } = useActiveContext()
  const save = useSaveStudent()
  const [fullName, setFullName] = useState(student?.fullName ?? '')
  const [guardianName, setGuardianName] = useState(student?.guardianName ?? '')
  const [guardianPhone, setGuardianPhone] = useState(student?.guardianPhone ?? '')
  const [guardianEmail, setGuardianEmail] = useState(student?.guardianEmail ?? '')
  const submit = async (isActive?: boolean) => {
    await save.mutateAsync({ orgId: orgId!, id: student?.id, fullName, guardianName, guardianPhone, guardianEmail, isActive })
    onDone()
  }
  return (
    <div className="space-y-4">
      <Field label="Student's name">
        <input className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </Field>
      <Field label="Guardian's name (optional)">
        <input className={inputClass} value={guardianName} onChange={(e) => setGuardianName(e.target.value)} />
      </Field>
      <Field label="Guardian's phone (optional)">
        <input className={inputClass} type="tel" value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} />
      </Field>
      <Field label="Guardian's email (optional)">
        <input className={inputClass} type="email" value={guardianEmail} onChange={(e) => setGuardianEmail(e.target.value)} />
      </Field>
      {!student && <p className="text-sm text-slate-500">If the student should be able to log in, ask DeskDusk to add a login for them.</p>}
      <ErrorBanner error={save.error} />
      <Button className="w-full" disabled={!fullName.trim()} loading={save.isPending} onClick={() => submit()}>
        {student ? 'Save changes' : 'Add student'}
      </Button>
      {student && (
        <>
          <Button className="w-full" variant="secondary" disabled={save.isPending} onClick={() => submit(!student.isActive)}>
            {student.isActive ? 'Student has left' : 'Student is back'}
          </Button>
          {student.isActive && <p className="text-xs text-slate-500">This takes them out of their classes. Attendance and income stay on record.</p>}
        </>
      )}
    </div>
  )
}

export function ClassForm({ cls, centre, onDone }: { cls: ClassView | null; centre: CentreOverview; onDone: () => void }) {
  const { orgId } = useActiveContext()
  const save = useSaveClass()
  const [name, setName] = useState(cls?.name ?? '')
  const [subject, setSubject] = useState(cls?.subject ?? '')
  const [teacherUserId, setTeacher] = useState(cls?.teacherUserId ?? centre.teachers[0]?.userId ?? '')
  const [classFormat, setFormat] = useState<ClassView['classFormat']>(cls?.classFormat ?? 'group')
  const [feeModel, setFeeModel] = useState<ClassView['feeModel']>(cls?.feeModel ?? 'per_session')
  const [fee, setFee] = useState(cls ? (cls.feeCents / 100).toFixed(2) : '')
  const [picked, setPicked] = useState<string[]>(cls?.students.map((s) => s.id) ?? [])
  const feeCents = parseDollarsToCents(fee)
  const tooMany = classFormat === 'one_to_one' && picked.length > 1

  const submit = async (isActive?: boolean) => {
    await save.mutateAsync({ orgId: orgId!, id: cls?.id, name, subject, teacherUserId, classFormat, feeModel, feeCents: feeCents ?? 0, isActive, studentIds: picked })
    onDone()
  }

  return (
    <div className="space-y-4">
      <Field label="Class name">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Subject (optional)">
        <input className={inputClass} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </Field>
      <Field label="Teacher">
        <select className={inputClass} value={teacherUserId} onChange={(e) => setTeacher(e.target.value)}>
          {centre.teachers.map((t) => (
            <option key={t.userId} value={t.userId}>
              {t.fullName}
            </option>
          ))}
        </select>
      </Field>
      <Segmented
        value={classFormat}
        onChange={setFormat}
        options={[
          { value: 'group', label: 'Group' },
          { value: 'one_to_one', label: 'One-to-one' },
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fee per student (S$)">
          <input className={inputClass} inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} />
        </Field>
        <Field label="Charged">
          <select className={inputClass} value={feeModel} onChange={(e) => setFeeModel(e.target.value as ClassView['feeModel'])}>
            <option value="per_session">Per session</option>
            <option value="monthly">Per month</option>
            <option value="per_term">Per term</option>
          </select>
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-slate-700">Students</legend>
        <div className="surface-inset max-h-56 overflow-y-auto rounded-lg px-3">
          {centre.students
            .filter((s) => s.isActive)
            .map((s) => (
              <label key={s.id} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--brand-600)]"
                  checked={picked.includes(s.id)}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((id) => id !== s.id))}
                />
                {s.fullName}
              </label>
            ))}
          {!centre.students.some((s) => s.isActive) && <p className="py-3 text-sm text-slate-500">Add students first, on the Students page.</p>}
        </div>
      </fieldset>
      <ErrorBanner error={tooMany ? 'A 1-to-1 class can only have one student.' : save.error} />
      <Button className="w-full" disabled={!name.trim() || !teacherUserId || feeCents === null || tooMany} loading={save.isPending} onClick={() => submit()}>
        {cls ? 'Save changes' : 'Add class'}
      </Button>
      {cls && (
        <>
          <Button className="w-full" variant="secondary" disabled={save.isPending || feeCents === null || tooMany} onClick={() => submit(false)}>
            Close this class
          </Button>
          <p className="text-xs text-slate-500">A closed class disappears from the lists. Its income and revenue share stay on record.</p>
        </>
      )}
    </div>
  )
}
