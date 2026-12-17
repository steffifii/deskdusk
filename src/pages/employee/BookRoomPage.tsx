import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAvailability, useBookClassSession, useCreateBooking, useMyClasses, useQuote, useRoomRates, useRooms, useSeats } from '../../api/hooks'
import { PayFromPicker, usePayFrom } from '../../components/PayFrom'
import { BookingCard } from '../../components/BookingCard'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Badge, Button, Card, ErrorBanner, Field, LoadingBlock, PageHeader, QtyStepper, Segmented, Sheet, Spinner, cx, inputClass } from '../../components/ui'
import { formatCents } from '../../lib/money'
import {
  addDays,
  formatDate,
  formatHours,
  formatWallTime,
  minutesToTime,
  sgParts,
  sgTimestamp,
  sgToday,
  timeToMinutes,
} from '../../lib/time'
import { useActiveContext } from '../../session/SessionContext'
import type { OrgType, Room, RoomRate, Seat } from '../../types'
import type { BookingRequest, BookingView } from '../../types/api'
import { useBase } from './useBase'

type Mode = 'whole_room' | 'free' | 'chosen'

const seatingLabel: Record<Room['seatingMode'], string> = {
  assigned: 'Chosen seats',
  free: 'Free sitting',
  both: 'Free sitting or chosen seats',
}

/** Opening hours for this audience (day for companies, night for tuition), optionally for one room. */
function windowFor(rates: RoomRate[], audience: OrgType, date: string, roomId?: string) {
  const relevant = rates.filter(
    (r) =>
      r.audience === audience &&
      (!roomId || r.roomId === roomId) &&
      r.effectiveFrom <= date &&
      (r.effectiveTo === null || r.effectiveTo >= date),
  )
  if (relevant.length === 0) return null
  return {
    start: Math.min(...relevant.map((r) => timeToMinutes(r.startTime))),
    end: Math.max(...relevant.map((r) => timeToMinutes(r.endTime))),
  }
}

function startSlots(win: { start: number; end: number } | null, date: string): number[] {
  if (!win) return []
  const slots: number[] = []
  const now = sgParts(new Date())
  const nowMin = date === now.date ? timeToMinutes(now.time) : -1
  for (let m = win.start; m <= win.end - 30; m += 30) if (m > nowMin) slots.push(m)
  return slots
}

/** forClass: teachers book a room for one of their classes (creates a class session). */
export default function BookRoomPage({ forClass = false }: { forClass?: boolean }) {
  const ctx = useActiveContext()
  const audience: OrgType = ctx.orgType ?? 'company'
  const rooms = useRooms()
  const rates = useRoomRates()
  const payWith = usePayFrom()
  const create = useCreateBooking()
  const bookSession = useBookClassSession()
  const classes = useMyClasses(ctx.orgId ?? '', forClass)
  const [classId, setClassId] = useState<string | null>(null)
  const cls = forClass ? (classes.data?.find((c) => c.id === classId) ?? classes.data?.[0] ?? null) : null
  const base = useBase()

  const [date, setDate] = useState<string | null>(null)
  const [start, setStart] = useState<number | null>(null)
  const [duration, setDuration] = useState(60)
  const [roomId, setRoomId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('whole_room')
  const [seatCount, setSeatCount] = useState(1)
  const [seatIds, setSeatIds] = useState<string[]>([])
  const [booked, setBooked] = useState<BookingView | null>(null)

  const today = sgToday()
  // Default to today, or tomorrow if today's hours are over.
  const effectiveDate = useMemo(() => {
    if (date) return date
    if (!rates.data) return today
    return startSlots(windowFor(rates.data, audience, today), today).length ? today : addDays(today, 1)
  }, [date, rates.data, audience, today])

  const room = rooms.data?.find((r) => r.id === roomId) ?? null
  const win = rates.data ? windowFor(rates.data, audience, effectiveDate, roomId ?? undefined) : null
  const slots = startSlots(win, effectiveDate)
  const effectiveStart = start !== null && slots.includes(start) ? start : (slots[0] ?? null)
  const maxDuration = win && effectiveStart !== null ? win.end - effectiveStart : 0
  const durations = Array.from({ length: Math.min(maxDuration, 10 * 60) / 30 }, (_, i) => (i + 1) * 30)
  const effectiveDuration = durations.includes(duration) ? duration : (durations.at(-1) ?? 60)

  const period =
    effectiveStart !== null
      ? {
          start: sgTimestamp(effectiveDate, minutesToTime(effectiveStart)),
          end: sgTimestamp(effectiveDate, minutesToTime(effectiveStart + effectiveDuration)),
        }
      : null

  const modes: { value: Mode; label: string }[] = room
    ? [
        { value: 'whole_room', label: 'Whole room' },
        ...(room.seatingMode !== 'assigned' ? [{ value: 'free' as Mode, label: 'Free sitting' }] : []),
        ...(room.seatingMode !== 'free' ? [{ value: 'chosen' as Mode, label: 'Choose seats' }] : []),
      ]
    : []
  const effectiveMode = modes.some((m) => m.value === mode) ? mode : 'whole_room'

  const availability = useAvailability(roomId, period?.start ?? null, period?.end ?? null)
  const seatsLeft = availability.data?.seatsLeft ?? 0
  const freeCount = Math.min(seatCount, Math.max(1, seatsLeft))

  const req: BookingRequest | null =
    room && period && ctx.orgId && (!forClass || cls)
      ? effectiveMode === 'whole_room'
        ? { orgId: ctx.orgId, roomId: room.id, start: period.start, end: period.end, scope: 'whole_room' }
        : effectiveMode === 'free'
          ? { orgId: ctx.orgId, roomId: room.id, start: period.start, end: period.end, scope: 'seats', seatCount: freeCount }
          : seatIds.length > 0
            ? { orgId: ctx.orgId, roomId: room.id, start: period.start, end: period.end, scope: 'seats', seatIds }
            : null
      : null
  const quote = useQuote(req)
  const balance = payWith.balanceCents
  const short = quote.data ? quote.data.priceCents > balance : false

  /** Steps are numbered from 1; class mode adds a "Which class?" step first. */
  const step0 = forClass ? 1 : 0
  const resetSeats = () => setSeatIds([])
  const confirm = async () => {
    if (!req) return
    const b = forClass && cls ? (await bookSession.mutateAsync({ ...req, classId: cls.id })).booking : await create.mutateAsync({ ...req, payFrom: payWith.payFrom })
    setBooked(b)
    // start fresh for the next booking (this room is now taken at that time)
    setRoomId(null)
    resetSeats()
    setSeatCount(1)
  }

  if (rooms.isPending || rates.isPending || (forClass && classes.isPending)) return <LoadingBlock />
  const saving = create.isPending || bookSession.isPending
  const saveError = create.error ?? bookSession.error

  return (
    <div className="space-y-6">
      <PageHeader
        title={forClass ? "Book a room for a class" : "Book a room"}
        subtitle={
          win ? (
            <>
              {audience === 'company' ? 'Day' : 'Night'} rates · open {formatWallTime(minutesToTime(win.start))} – {formatWallTime(minutesToTime(win.end))}
            </>
          ) : undefined
        }
      />

      {forClass && (
        <Card>
          <StepTitle n={0 + step0}>Which class?</StepTitle>
          {classes.data?.length === 0 ? (
            <p className="text-sm text-slate-500">You have no classes at {ctx.orgName} yet.</p>
          ) : (
            <Field label="Class" hint={cls ? `${cls.classFormat === 'group' ? 'Group' : 'One-to-one'} · ${cls.students.length} student${cls.students.length === 1 ? '' : 's'}` : undefined}>
              <select className={inputClass} value={cls?.id ?? ''} onChange={(e) => setClassId(e.target.value)}>
                {classes.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </Card>
      )}

      {/* 1. When */}
      <Card>
        <StepTitle n={1 + step0}>When?</StepTitle>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date">
            <input
              type="date"
              className={inputClass}
              min={today}
              max={addDays(today, 60)}
              value={effectiveDate}
              onChange={(e) => {
                if (e.target.value) {
                  setDate(e.target.value)
                  resetSeats()
                }
              }}
            />
          </Field>
          <Field label="Start">
            <select
              className={inputClass}
              value={effectiveStart ?? ''}
              disabled={slots.length === 0}
              onChange={(e) => {
                setStart(Number(e.target.value))
                resetSeats()
              }}
            >
              {slots.length === 0 && <option value="">No times left</option>}
              {slots.map((m) => (
                <option key={m} value={m}>
                  {formatWallTime(minutesToTime(m))}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Duration">
            <select
              className={inputClass}
              value={effectiveDuration}
              disabled={durations.length === 0}
              onChange={(e) => {
                setDuration(Number(e.target.value))
                resetSeats()
              }}
            >
              {durations.map((m) => (
                <option key={m} value={m}>
                  {formatHours(m / 60)}
                  {effectiveStart !== null ? ` (until ${formatWallTime(minutesToTime(effectiveStart + m))})` : ''}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {slots.length === 0 && <p className="mt-3 text-sm text-amber-700">No more times on {formatDate(effectiveDate)}. Pick another date.</p>}
      </Card>

      {/* 2. Which room */}
      <Card>
        <StepTitle n={2 + step0}>Which room?</StepTitle>
        <div className="space-y-2">
          {rooms.data?.map((r) => (
            <RoomOption
              key={r.id}
              room={r}
              rates={rates.data ?? []}
              audience={audience}
              date={effectiveDate}
              period={period}
              selected={r.id === roomId}
              onSelect={() => {
                setRoomId(r.id)
                resetSeats()
                setSeatCount(1)
              }}
            />
          ))}
        </div>
      </Card>

      {/* 3. Whole room or seats */}
      {room && period && (
        <Card>
          <StepTitle n={3 + step0}>Whole room or seats?</StepTitle>
          <Segmented<Mode>
            value={effectiveMode}
            onChange={(m) => {
              setMode(m)
              resetSeats()
            }}
            options={modes}
          />
          <div className="mt-4">
            {availability.isPending ? (
              <div className="flex justify-center py-6 text-slate-400">
                <Spinner />
              </div>
            ) : effectiveMode === 'whole_room' ? (
              <p className="text-sm text-slate-600">
                You get all of {room.name} ({room.capacity} {room.capacity === 1 ? 'person' : 'people'}) to yourself.
                {availability.data?.anyBookingOverlaps && <span className="mt-1 block font-semibold text-error">Someone has already booked part of this room at that time.</span>}
              </p>
            ) : effectiveMode === 'free' ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">How many seats?</p>
                  <p className="text-sm text-slate-500">
                    {availability.data?.wholeRoomTaken ? 'The room is booked as a whole at that time.' : `${seatsLeft} of ${room.capacity} seats free at that time. Sit anywhere.`}
                  </p>
                </div>
                <QtyStepper label="seats" value={freeCount} min={1} max={Math.max(1, seatsLeft)} onChange={setSeatCount} />
              </div>
            ) : (
              <SeatPicker
                room={room}
                takenSeatIds={availability.data?.takenSeatIds ?? []}
                blocked={!!availability.data?.wholeRoomTaken}
                selected={seatIds}
                onToggle={(id) => setSeatIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
              />
            )}
          </div>
        </Card>
      )}

      {/* 4. Price + pay */}
      {room && period && (
        <Card>
          <StepTitle n={4 + step0}>Check and pay</StepTitle>
          {!req ? (
            <p className="text-sm text-slate-500">Tap at least one seat on the map to see the price.</p>
          ) : quote.isPending ? (
            <div className="flex items-center gap-2 text-slate-500">
              <Spinner className="size-5" /> Checking availability and price…
            </div>
          ) : quote.error ? (
            <ErrorBanner error={quote.error} />
          ) : quote.data ? (
            <div className="space-y-3">
              <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
                <Row label={room.name} value={`${formatDate(effectiveDate)}, ${formatWallTime(minutesToTime(effectiveStart!))} – ${formatWallTime(minutesToTime(effectiveStart! + effectiveDuration))}`} />
                <Row
                  label={`${quote.data.audience === 'company' ? 'Day' : 'Night'} rate`}
                  value={`${formatCents(quote.data.rateCents)} per ${quote.data.priceBasis === 'room_per_hour' ? 'room' : 'seat'} per hour`}
                />
                <Row
                  label="Calculation"
                  value={`${formatHours(quote.data.hours)}${quote.data.priceBasis === 'seat_per_hour' ? ` × ${quote.data.units} seat${quote.data.units === 1 ? '' : 's'}` : ''}`}
                />
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold">
                  <span>Total</span>
                  <Money cents={quote.data.priceCents} />
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>{payWith.payFrom === 'company' ? 'Company wallet balance' : 'Wallet balance'}</span>
                  <Money cents={balance} />
                </div>
              </div>
              <PayFromPicker pay={payWith} />
              {short && (
                <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                  You need <Money cents={quote.data.priceCents - balance} className="font-bold" /> more.{' '}
                  <Link to={`${base}/topup`} className="font-bold underline">
                    Top up {payWith.walletLabel}
                  </Link>
                </div>
              )}
              <ErrorBanner error={saveError} />
              <Button className="w-full" disabled={short} loading={saving} onClick={confirm} icon="wallet">
                Pay {formatCents(quote.data.priceCents)} and book
              </Button>
            </div>
          ) : null}
        </Card>
      )}

      <BookedSheet booking={booked} onClose={() => setBooked(null)} />
    </div>
  )
}

function StepTitle({ n, children }: { n: number; children: string }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 font-bold">
      <span className="grid size-7 place-items-center rounded-full bg-brand-gradient text-sm text-on-brand shadow-brand">{n}</span>
      {children}
    </h2>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-800">{value}</span>
    </div>
  )
}

function RoomOption({
  room,
  rates,
  audience,
  date,
  period,
  selected,
  onSelect,
}: {
  room: Room
  rates: RoomRate[]
  audience: OrgType
  date: string
  period: { start: string; end: string } | null
  selected: boolean
  onSelect: () => void
}) {
  const avail = useAvailability(room.id, period?.start ?? null, period?.end ?? null)
  const roomRates = rates.filter((r) => r.roomId === room.id && r.audience === audience && r.effectiveFrom <= date && (r.effectiveTo === null || r.effectiveTo >= date))
  const perRoom = roomRates.find((r) => r.priceBasis === 'room_per_hour')
  const perSeat = roomRates.find((r) => r.priceBasis === 'seat_per_hour')

  let status: { tone: 'green' | 'amber' | 'rose'; text: string } | null = null
  if (avail.data) {
    const a = avail.data
    if (a.wholeRoomTaken || a.seatsLeft === 0) status = { tone: 'rose', text: 'Fully booked' }
    else if (a.anyBookingOverlaps) status = { tone: 'amber', text: `${a.seatsLeft} of ${a.capacity} seats free` }
    else status = { tone: 'green', text: 'Free' }
  }

  return (
    <button
      onClick={onSelect}
      className={cx(
        'flex w-full items-start gap-3 rounded-2xl p-3 text-left ring-1 transition',
        selected ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-white/80 ring-slate-200 hover:ring-slate-300',
      )}
    >
      <span className={cx('grid size-12 shrink-0 place-items-center rounded-xl', selected ? 'bg-brand-gradient text-on-brand shadow-brand' : 'bg-slate-100 text-slate-600')}>
        <Icon name="door" className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold">{room.name}</span>
          {status && <Badge tone={status.tone}>{status.text}</Badge>}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Icon name="users" className="size-3.5" /> {room.capacity}
          </span>
          <span>{seatingLabel[room.seatingMode]}</span>
        </span>
        <span className="mt-1 block text-sm text-slate-600">
          {perRoom && <>Room {formatCents(perRoom.priceCents)}/hr</>}
          {perRoom && perSeat && ' · '}
          {perSeat && <>Seat {formatCents(perSeat.priceCents)}/hr</>}
        </span>
      </span>
    </button>
  )
}

/** Tap seats on a simple floor plan. */
function SeatPicker({
  room,
  takenSeatIds,
  blocked,
  selected,
  onToggle,
}: {
  room: Room
  takenSeatIds: string[]
  blocked: boolean
  selected: string[]
  onToggle: (id: string) => void
}) {
  const seats = useSeats(room.id)
  if (seats.isPending) return <LoadingBlock />
  const list = seats.data ?? []
  const meeting = list.length <= 6
  const cols = meeting ? 3 : 4
  const rows: Seat[][] = []
  for (let i = 0; i < list.length; i += cols) rows.push(list.slice(i, i + cols))

  const seatButton = (s: Seat) => {
    const taken = blocked || takenSeatIds.includes(s.id)
    const isSel = selected.includes(s.id)
    return (
      <button
        key={s.id}
        type="button"
        disabled={taken}
        onClick={() => onToggle(s.id)}
        aria-pressed={isSel}
        aria-label={`Seat ${s.label}${taken ? ', taken' : isSel ? ', selected' : ''}`}
        className={cx(
          'flex min-h-14 flex-col items-center justify-center rounded-xl text-sm font-bold transition',
          taken
            ? 'cursor-not-allowed bg-slate-100 text-slate-300 line-through'
            : isSel
              ? 'bg-brand-gradient text-on-brand shadow-brand ring-2 ring-white/70'
              : 'bg-white/80 text-slate-700 ring-1 ring-slate-300 hover:ring-brand-400',
        )}
      >
        <Icon name="seat" className="size-5" />
        {s.label}
      </button>
    )
  }

  return (
    <div>
      <div className="rounded-2xl bg-slate-50 p-3 sm:p-4">
        {meeting ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">{rows[0]?.map(seatButton)}</div>
            <div className="grid min-h-10 place-items-center rounded-xl bg-amber-100 text-xs font-semibold tracking-wide text-amber-800 uppercase">Table</div>
            <div className="grid grid-cols-3 gap-2">{rows[1]?.map(seatButton)}</div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid min-h-9 place-items-center rounded-xl bg-slate-200 text-xs font-semibold tracking-wide text-slate-600 uppercase">Front · whiteboard</div>
            {rows.map((row, i) => (
              <div key={i} className="grid grid-cols-4 gap-2">
                {row.map(seatButton)}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
        <Legend className="bg-white/80 ring-1 ring-slate-300" label="Free" />
        <Legend className="bg-brand-gradient" label="Your pick" />
        <Legend className="bg-slate-200" label="Taken" />
        <span className="ml-auto font-semibold text-slate-700">
          {selected.length} seat{selected.length === 1 ? '' : 's'} selected
        </span>
      </div>
    </div>
  )
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx('size-3.5 rounded', className)} /> {label}
    </span>
  )
}

function BookedSheet({ booking, onClose }: { booking: BookingView | null; onClose: () => void }) {
  const base = useBase()
  return (
    <Sheet open={!!booking} onClose={onClose} title="You're booked!">
      {booking && (
        <div className="space-y-4">
          <BookingCard b={booking} />
          <p className="text-sm text-slate-500">
            Paid {formatCents(booking.priceCents)} from {booking.paidFrom === 'company' ? `the ${booking.orgName} company wallet` : 'your wallet'}. Need to cancel? Send a request from My bookings.
          </p>
          <div className="grid gap-2">
            <Link to={`${base}/bookings`} className="inline-flex min-h-12 items-center justify-center rounded-full btn-gloss font-semibold text-white shadow-brand inset-shadow-gloss hover:brightness-110 active:inset-shadow-pressed">
              View my bookings
            </Link>
            <Button variant="ghost" onClick={onClose}>
              Book another
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
