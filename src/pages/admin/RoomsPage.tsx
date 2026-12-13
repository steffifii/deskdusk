import { useState } from 'react'
import { useAddSeat, useCreateRoom, useRoomsAdmin, useSetSeatActive, useUpdateRate, useUpdateRoom } from '../../api/hooks'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Badge, Button, Card, ErrorBanner, Field, LoadingBlock, PageHeader, Segmented, Sheet, cx, inputClass } from '../../components/ui'
import { formatCents, parseDollarsToCents } from '../../lib/money'
import { formatWallTime } from '../../lib/time'
import type { Room, RoomRate } from '../../types'
import type { RoomAdminView } from '../../types/api'

const modeLabel: Record<Room['seatingMode'], string> = { free: 'Free sitting', assigned: 'Chosen seats', both: 'Both' }

export default function RoomsPage() {
  const rooms = useRoomsAdmin()
  const addSeat = useAddSeat()
  const setSeat = useSetSeatActive()
  const [editing, setEditing] = useState<RoomAdminView | null>(null)
  const [editingRate, setEditingRate] = useState<RoomRate | null>(null)
  const [creating, setCreating] = useState(false)

  return (
    <div className="space-y-4">
      <PageHeader title="Rooms & rates" subtitle="Day rates are for companies, night rates for tuition centres." />
      <Button icon="plus" onClick={() => setCreating(true)}>
        Add a room
      </Button>
      <ErrorBanner error={addSeat.error ?? setSeat.error} />
      {rooms.isPending ? (
        <LoadingBlock />
      ) : (
        rooms.data?.map((r) => {
          const active = r.seats.filter((s) => s.isActive)
          return (
            <Card key={r.id} className={cx(!r.isActive && 'opacity-60')}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{r.name}</h2>
                  <p className="text-sm text-slate-500">
                    Capacity {r.capacity} · {modeLabel[r.seatingMode]}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!r.isActive && <Badge tone="rose">Closed</Badge>}
                  <Button size="md" variant="secondary" icon="edit" onClick={() => setEditing(r)}>
                    Edit
                  </Button>
                </div>
              </div>

              {r.seatingMode !== 'free' || r.seats.length > 0 ? (
                <>
                  <h3 className="mt-4 mb-2 text-xs font-bold tracking-wide text-slate-500 uppercase">
                    Seats ({active.length} of {r.capacity})
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {active.map((s) => (
                      <span key={s.id} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 py-1 pr-1 pl-2.5 text-sm font-semibold">
                        {s.label}
                        <button
                          onClick={() => setSeat.mutate({ seatId: s.id, isActive: false })}
                          className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-white hover:text-rose-600"
                          aria-label={`Remove seat ${s.label}`}
                        >
                          <Icon name="x" className="size-3.5" />
                        </button>
                      </span>
                    ))}
                    {active.length < r.capacity && (
                      <button onClick={() => addSeat.mutate(r.id)} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
                        <Icon name="plus" className="size-4" /> Seat
                      </button>
                    )}
                  </div>
                </>
              ) : null}

              <h3 className="mt-4 mb-2 text-xs font-bold tracking-wide text-slate-500 uppercase">Rates</h3>
              <ul className="divide-y divide-slate-100">
                {r.rates.map((rate) => (
                  <li key={rate.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="text-sm">
                      <Badge tone={rate.audience === 'company' ? 'brand' : 'violet'}>{rate.audience === 'company' ? 'Day' : 'Night'}</Badge>{' '}
                      <span className="text-slate-600">
                        {rate.priceBasis === 'room_per_hour' ? 'Whole room' : 'Per seat'} · {formatWallTime(rate.startTime)}–{formatWallTime(rate.endTime)}
                      </span>
                    </div>
                    <button onClick={() => setEditingRate(rate)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 font-bold hover:bg-slate-50">
                      <Money cents={rate.priceCents} />
                      <span className="text-xs font-normal text-slate-500">/hr</span>
                      <Icon name="edit" className="size-4 text-slate-400" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )
        })
      )}
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={`Edit ${editing?.name ?? ''}`}>
        {editing && <RoomForm key={editing.id} room={editing} onDone={() => setEditing(null)} />}
      </Sheet>
      <Sheet open={!!editingRate} onClose={() => setEditingRate(null)} title="Edit rate">
        {editingRate && <RateForm key={editingRate.id} rate={editingRate} onDone={() => setEditingRate(null)} />}
      </Sheet>
      <Sheet open={creating} onClose={() => setCreating(false)} title="Add a room">
        {creating && <NewRoomForm onDone={() => setCreating(false)} />}
      </Sheet>
    </div>
  )
}

function RoomForm({ room, onDone }: { room: RoomAdminView; onDone: () => void }) {
  const update = useUpdateRoom()
  const [name, setName] = useState(room.name)
  const [capacity, setCapacity] = useState(String(room.capacity))
  const [mode, setMode] = useState(room.seatingMode)
  const save = async (patch: Parameters<typeof update.mutateAsync>[0]['patch']) => {
    await update.mutateAsync({ id: room.id, patch })
    onDone()
  }
  return (
    <div className="space-y-4">
      <Field label="Name">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Capacity (people)">
        <input className={inputClass} inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
      </Field>
      <div>
        <span className="mb-1.5 block text-sm font-semibold text-slate-700">Seating</span>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'free', label: 'Free sitting' },
            { value: 'assigned', label: 'Chosen seats' },
            { value: 'both', label: 'Both' },
          ]}
        />
      </div>
      <ErrorBanner error={update.error} />
      <Button className="w-full" loading={update.isPending} onClick={() => save({ name, capacity: Number(capacity), seatingMode: mode })}>
        Save changes
      </Button>
      <Button className="w-full" variant={room.isActive ? 'secondary' : 'ghost'} onClick={() => save({ isActive: !room.isActive })}>
        {room.isActive ? 'Close room for bookings' : 'Re-open room'}
      </Button>
    </div>
  )
}

function RateForm({ rate, onDone }: { rate: RoomRate; onDone: () => void }) {
  const update = useUpdateRate()
  const [price, setPrice] = useState((rate.priceCents / 100).toFixed(2))
  const [start, setStart] = useState(rate.startTime)
  const [end, setEnd] = useState(rate.endTime)
  const cents = parseDollarsToCents(price)
  return (
    <div className="space-y-4">
      <p className="text-slate-600">
        {rate.audience === 'company' ? 'Day rate (companies)' : 'Night rate (tuition)'} · {rate.priceBasis === 'room_per_hour' ? 'whole room' : 'per seat'}, per hour
      </p>
      <Field label="Price per hour (S$)">
        <input className={inputClass} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="From">
          <input type="time" step={1800} className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Until">
          <input type="time" step={1800} className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      <ErrorBanner error={update.error} />
      <Button
        className="w-full"
        disabled={cents === null}
        loading={update.isPending}
        onClick={async () => {
          await update.mutateAsync({ id: rate.id, patch: { priceCents: cents ?? 0, startTime: start, endTime: end } })
          onDone()
        }}
      >
        Save {cents !== null ? `${formatCents(cents)}/hr` : ''}
      </Button>
    </div>
  )
}

function NewRoomForm({ onDone }: { onDone: () => void }) {
  const create = useCreateRoom()
  const [name, setName] = useState('')
  const [capacity, setCapacity] = useState('8')
  const [mode, setMode] = useState<Room['seatingMode']>('both')
  const [prices, setPrices] = useState({ dayRoom: '50', daySeat: '6', nightRoom: '40', nightSeat: '5' })
  const cents = Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, parseDollarsToCents(v)])) as Record<keyof typeof prices, number | null>
  const valid = name.trim() && Number(capacity) > 0 && Object.values(cents).every((c) => c !== null)
  const priceField = (key: keyof typeof prices, label: string) => (
    <Field label={label}>
      <input className={inputClass} inputMode="decimal" value={prices[key]} onChange={(e) => setPrices((p) => ({ ...p, [key]: e.target.value }))} />
    </Field>
  )
  return (
    <div className="space-y-4">
      <Field label="Name">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Classroom 2" />
      </Field>
      <Field label="Capacity (people)" hint="Rooms with chosen seats get one seat per person.">
        <input className={inputClass} inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
      </Field>
      <div>
        <span className="mb-1.5 block text-sm font-semibold text-slate-700">Seating</span>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'free', label: 'Free sitting' },
            { value: 'assigned', label: 'Chosen seats' },
            { value: 'both', label: 'Both' },
          ]}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {priceField('dayRoom', 'Day · room/hr (S$)')}
        {priceField('daySeat', 'Day · seat/hr (S$)')}
        {priceField('nightRoom', 'Night · room/hr (S$)')}
        {priceField('nightSeat', 'Night · seat/hr (S$)')}
      </div>
      <p className="text-xs text-slate-500">Day rates: 8 am–6 pm. Night rates: 6 pm–10 pm. You can change these after.</p>
      <ErrorBanner error={create.error} />
      <Button
        className="w-full"
        disabled={!valid}
        loading={create.isPending}
        onClick={async () => {
          await create.mutateAsync({
            name,
            capacity: Number(capacity),
            seatingMode: mode,
            dayRoomCents: cents.dayRoom ?? 0,
            daySeatCents: cents.daySeat ?? 0,
            nightRoomCents: cents.nightRoom ?? 0,
            nightSeatCents: cents.nightSeat ?? 0,
          })
          onDone()
        }}
      >
        Add room
      </Button>
    </div>
  )
}
