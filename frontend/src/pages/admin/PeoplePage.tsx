import { useState } from 'react'
import {
  useAddPerson,
  useChangeMembership,
  useChangePerson,
  useCreatePasswordLink,
  useOrganisations,
  usePeople,
  useStudentsWithoutLogin,
} from '../../api/hooks'
import { Badge, Button, ErrorBanner, Field, InfoBanner, LoadingBlock, PageHeader, Sheet, cx, inputClass } from '../../components/ui'
import { formatDateTime } from '../../lib/time'
import type { RoleCode } from '../../types'
import type { Organisation, Person } from '../../types/api'

const ROLES: Record<Organisation['orgType'], { code: RoleCode; label: string }[]> = {
  company: [
    { code: 'employee', label: 'Employee' },
    { code: 'manager', label: 'Manager' },
  ],
  tuition_centre: [
    { code: 'teacher', label: 'Teacher' },
    { code: 'student', label: 'Student' },
    { code: 'centre_admin', label: 'Centre admin' },
  ],
}

export default function PeoplePage() {
  const people = usePeople()
  const orgs = useOrganisations()
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string | null>(null) // a person's id, or 'new'
  const find = search.trim().toLowerCase()
  const shown = (people.data ?? []).filter((p) => `${p.fullName} ${p.email} ${p.memberships.map((m) => m.orgName).join(' ')}`.toLowerCase().includes(find))
  const person = people.data?.find((p) => p.id === open)

  return (
    <div className="space-y-4">
      <PageHeader title="People" subtitle="Everyone with a login, and where they belong." />
      <Button icon="plus" onClick={() => setOpen('new')} disabled={!orgs.data?.length}>
        Add a person
      </Button>
      {orgs.data?.length === 0 && <InfoBanner>Add a company or tuition centre under Organisations first.</InfoBanner>}
      <ErrorBanner error={people.error ?? orgs.error} />
      <input className={inputClass} type="search" placeholder="Search by name, email or place" aria-label="Search people" value={search} onChange={(e) => setSearch(e.target.value)} />
      {people.isPending ? (
        <LoadingBlock />
      ) : (
        <ul className="divide-y divide-slate-200 rounded-xl surface px-4">
          {shown.map((p) => (
            <li key={p.id}>
              <button onClick={() => setOpen(p.id)} className="flex min-h-16 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-left">
                <span className="min-w-0">
                  <span className="block font-semibold">{p.fullName}</span>
                  <span className="block truncate text-sm text-slate-500">{p.email}</span>
                  <span className="block text-sm text-slate-500">
                    {[p.isPlatformAdmin && 'DeskDusk staff', ...p.memberships.filter((m) => m.isActive).map((m) => `${m.roleName} at ${m.orgName}`)].filter(Boolean).join(', ') || 'No role'}
                  </span>
                </span>
                {!p.hasPassword && <Badge tone="amber">No password yet</Badge>}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="py-4 text-sm text-slate-500">Nobody found.</li>}
        </ul>
      )}
      <Sheet open={open === 'new' && !!orgs.data} onClose={() => setOpen(null)} title="Add a person">
        {orgs.data && people.data && <AddPerson orgs={orgs.data} people={people.data} onDone={(p) => setOpen(p.id)} />}
      </Sheet>
      <Sheet open={!!person} onClose={() => setOpen(null)} title={person?.fullName ?? ''}>
        {person && <PersonDetails key={person.id} person={person} orgs={orgs.data ?? []} people={people.data ?? []} />}
      </Sheet>
    </div>
  )
}

function managersAt(people: Person[], orgId: string) {
  return people.flatMap((p) => p.memberships.filter((m) => m.orgId === orgId && m.roleCode === 'manager' && m.isActive).map((m) => ({ id: m.id, name: p.fullName })))
}

/** Place, role, and what that role needs (a manager, or the student it belongs to). */
function RoleFields({ orgs, people, value, onChange }: { orgs: Organisation[]; people: Person[]; value: RoleChoice; onChange: (v: RoleChoice) => void }) {
  const students = useStudentsWithoutLogin()
  const active = orgs.filter((o) => o.isActive)
  const org = active.find((o) => o.id === value.orgId)
  const free = (students.data ?? []).filter((s) => s.orgId === value.orgId)
  return (
    <>
      <Field label="Company or centre">
        <select className={inputClass} value={value.orgId} onChange={(e) => onChange({ orgId: e.target.value, roleCode: '', managerMembershipId: '', studentId: '' })}>
          <option value="">Choose…</option>
          {active.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </Field>
      {org && (
        <Field label="Role">
          <select className={inputClass} value={value.roleCode} onChange={(e) => onChange({ ...value, roleCode: e.target.value as RoleCode, managerMembershipId: '', studentId: '' })}>
            <option value="">Choose…</option>
            {ROLES[org.orgType].map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {value.roleCode === 'employee' && (
        <Field label="Manager">
          <select className={inputClass} value={value.managerMembershipId} onChange={(e) => onChange({ ...value, managerMembershipId: e.target.value })}>
            <option value="">No manager</option>
            {managersAt(people, value.orgId).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {value.roleCode === 'student' && free.length > 0 && (
        <Field label="Student" hint="Pick the student the centre already added, so their classes show up.">
          <select className={inputClass} value={value.studentId} onChange={(e) => onChange({ ...value, studentId: e.target.value })}>
            <option value="">A new student</option>
            {free.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>
        </Field>
      )}
    </>
  )
}

interface RoleChoice {
  orgId: string
  roleCode: RoleCode | ''
  managerMembershipId: string
  studentId: string
}
const NO_ROLE: RoleChoice = { orgId: '', roleCode: '', managerMembershipId: '', studentId: '' }

const roleBody = (r: RoleChoice) => ({
  orgId: r.orgId,
  roleCode: r.roleCode as RoleCode,
  managerMembershipId: r.managerMembershipId || undefined,
  studentId: r.studentId || undefined,
})

function AddPerson({ orgs, people, onDone }: { orgs: Organisation[]; people: Person[]; onDone: (p: Person) => void }) {
  const add = useAddPerson()
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState(NO_ROLE)
  const known = people.find((p) => p.email.toLowerCase() === email.trim().toLowerCase())
  return (
    <div className="space-y-4">
      <Field label="Email">
        <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      {known ? (
        <InfoBanner>{known.fullName} already has a login. They only get the extra role.</InfoBanner>
      ) : (
        <>
          <Field label="Full name">
            <input className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="Phone (optional)">
            <input className={inputClass} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
        </>
      )}
      <RoleFields orgs={orgs} people={people} value={role} onChange={setRole} />
      <ErrorBanner error={add.error} />
      <Button
        className="w-full"
        disabled={!email.trim() || !(known || fullName.trim()) || !role.roleCode}
        loading={add.isPending}
        onClick={async () => onDone(await add.mutateAsync({ email, fullName: known?.fullName ?? fullName, phone, ...roleBody(role) }))}
      >
        Add person
      </Button>
    </div>
  )
}

function PersonDetails({ person, orgs, people }: { person: Person; orgs: Organisation[]; people: Person[] }) {
  const change = useChangePerson()
  const membership = useChangeMembership()
  const add = useAddPerson()
  const [fullName, setFullName] = useState(person.fullName)
  const [email, setEmail] = useState(person.email)
  const [phone, setPhone] = useState(person.phone ?? '')
  const [role, setRole] = useState<RoleChoice | null>(null)
  const edited = fullName !== person.fullName || email !== person.email || phone !== (person.phone ?? '')

  return (
    <div className="space-y-6">
      <PasswordLinkBox person={person} />

      <section className="space-y-2">
        <h3 className="font-semibold">Roles</h3>
        {person.isPlatformAdmin && <p className="text-sm text-slate-500">DeskDusk staff (platform admin)</p>}
        {person.memberships.map((m) => (
          <div key={m.id} className="surface-inset space-y-2 rounded-lg p-3">
            <div className="flex items-center justify-between gap-3">
              <span className={cx('text-sm', !m.isActive && 'opacity-50')}>
                <span className="block font-semibold">{m.orgName}</span>
                {m.roleName}
                {!m.isActive && ' · removed'}
              </span>
              <Button
                size="md"
                variant="secondary"
                disabled={membership.isPending}
                aria-label={`${m.isActive ? 'Remove from' : 'Add back to'} ${m.orgName}`}
                onClick={() => membership.mutate({ id: m.id, isActive: !m.isActive })}
              >
                {m.isActive ? 'Remove' : 'Add back'}
              </Button>
            </div>
            {m.isActive && m.roleCode === 'employee' && (
              <Field label="Manager">
                <select
                  className={inputClass}
                  value={m.managerMembershipId ?? ''}
                  disabled={membership.isPending}
                  onChange={(e) => membership.mutate({ id: m.id, managerMembershipId: e.target.value })}
                >
                  {!m.managerMembershipId && <option value="">No manager</option>}
                  {managersAt(people, m.orgId).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
        ))}
        <ErrorBanner error={membership.error ?? add.error} />
        {role ? (
          <div className="space-y-3">
            <RoleFields orgs={orgs} people={people} value={role} onChange={setRole} />
            <Button
              className="w-full"
              disabled={!role.roleCode}
              loading={add.isPending}
              onClick={async () => {
                await add.mutateAsync({ email: person.email, fullName: person.fullName, ...roleBody(role) })
                setRole(null)
              }}
            >
              Add this role
            </Button>
          </div>
        ) : (
          <Button size="md" variant="ghost" icon="plus" onClick={() => setRole(NO_ROLE)}>
            Add another role
          </Button>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="font-semibold">Details</h3>
        <Field label="Full name">
          <input className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Phone">
          <input className={inputClass} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <ErrorBanner error={change.error} />
        <Button className="w-full" disabled={!edited} loading={change.isPending} onClick={() => change.mutate({ id: person.id, fullName, email, phone })}>
          Save changes
        </Button>
      </section>
    </div>
  )
}

/** There is no email service: the admin copies the link and sends it to the person. */
function PasswordLinkBox({ person }: { person: Person }) {
  const create = useCreatePasswordLink()
  const [copied, setCopied] = useState(false)
  const link = create.data
  return (
    <section className="space-y-3">
      {!person.hasPassword && !link && <InfoBanner tone="amber">{person.fullName} can't log in yet. Create a link and send it to them.</InfoBanner>}
      {link ? (
        <>
          <Field label="Password link" hint={`Send this only to ${person.fullName}. It works once, until ${formatDateTime(link.expiresAt)}.`}>
            <input className={inputClass} readOnly value={link.link} onFocus={(e) => e.target.select()} />
          </Field>
          <Button
            className="w-full"
            onClick={async () => {
              await navigator.clipboard.writeText(link.link)
              setCopied(true)
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
        </>
      ) : (
        <Button className="w-full" variant={person.hasPassword ? 'secondary' : 'primary'} icon="lock" loading={create.isPending} onClick={() => create.mutate(person.id)}>
          {person.hasPassword ? 'Create a password reset link' : 'Create password link'}
        </Button>
      )}
      <ErrorBanner error={create.error} />
    </section>
  )
}
