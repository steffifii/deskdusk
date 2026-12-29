import { useState } from 'react'
import { useOrganisations, useSaveOrganisation } from '../../api/hooks'
import { Badge, Button, EmptyState, ErrorBanner, Field, LoadingBlock, PageHeader, Segmented, Sheet, cx, inputClass } from '../../components/ui'
import { Icon } from '../../components/icons'
import type { Organisation } from '../../types/api'

export default function OrganisationsPage() {
  const orgs = useOrganisations()
  const [editing, setEditing] = useState<Organisation | 'new' | null>(null)
  return (
    <div className="space-y-4">
      <PageHeader title="Organisations" subtitle="The companies and tuition centres that use the space." />
      <Button icon="plus" onClick={() => setEditing('new')}>
        Add an organisation
      </Button>
      <ErrorBanner error={orgs.error} />
      {orgs.isPending ? (
        <LoadingBlock />
      ) : orgs.data?.length === 0 ? (
        <EmptyState icon="building" title="No organisations yet">Add a company or tuition centre first, then its people.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-xl surface px-4">
          {orgs.data?.map((o) => (
            <li key={o.id} className={cx(!o.isActive && 'opacity-50')}>
              <button onClick={() => setEditing(o)} className="flex min-h-16 w-full items-center justify-between gap-3 py-3 text-left">
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-semibold">
                    {o.name} <Icon name="edit" className="size-3.5 text-slate-400" />
                  </span>
                  <span className="text-sm text-slate-500">
                    {o.peopleCount} {o.peopleCount === 1 ? 'person' : 'people'}
                    {!o.isActive && ' · switched off'}
                  </span>
                </span>
                <Badge tone={o.orgType === 'company' ? 'brand' : 'violet'}>{o.orgType === 'company' ? 'Company' : 'Tuition centre'}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add an organisation' : 'Edit organisation'}>
        {editing && <OrgForm key={editing === 'new' ? 'new' : editing.id} org={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </div>
  )
}

function OrgForm({ org, onDone }: { org: Organisation | null; onDone: () => void }) {
  const save = useSaveOrganisation()
  const [name, setName] = useState(org?.name ?? '')
  const [orgType, setOrgType] = useState<Organisation['orgType']>(org?.orgType ?? 'company')
  const [uen, setUen] = useState(org?.uen ?? '')
  const [billingEmail, setBillingEmail] = useState(org?.billingEmail ?? '')
  const submit = async (patch: { isActive?: boolean } = {}) => {
    await save.mutateAsync({ id: org?.id, name, orgType, uen, billingEmail, ...patch })
    onDone()
  }
  return (
    <div className="space-y-4">
      {!org && (
        <Segmented
          value={orgType}
          onChange={setOrgType}
          options={[
            { value: 'company', label: 'Company' },
            { value: 'tuition_centre', label: 'Tuition centre' },
          ]}
        />
      )}
      <Field label="Name">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="UEN (optional)">
        <input className={inputClass} value={uen} onChange={(e) => setUen(e.target.value)} />
      </Field>
      <Field label="Billing email (optional)">
        <input className={inputClass} type="email" value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} />
      </Field>
      {!org && orgType === 'tuition_centre' && <p className="text-sm text-slate-500">Revenue share starts at 20%. You can change it under Revenue share.</p>}
      <ErrorBanner error={save.error} />
      <Button className="w-full" disabled={!name.trim()} loading={save.isPending} onClick={() => submit()}>
        {org ? 'Save changes' : 'Add organisation'}
      </Button>
      {org && (
        <>
          <Button className="w-full" variant="secondary" disabled={save.isPending} onClick={() => submit({ isActive: !org.isActive })}>
            {org.isActive ? 'Switch off' : 'Switch on again'}
          </Button>
          {org.isActive && <p className="text-xs text-slate-500">Switching off stops everyone there from using it. Bookings and payments stay on record.</p>}
        </>
      )}
    </div>
  )
}
