import { useState } from 'react'
import { useBookingsOn, useRooms } from '../../api/hooks'
import { describeScope } from '../../components/BookingCard'
import { Icon } from '../../components/icons'
import { Money } from '../../components/Money'
import { Badge, EmptyState, LoadingBlock, PageHeader, cx, inputClass } from '../../components/ui'
import { addDays, formatDate, formatRange, sgParts, sgToday, timeToMinutes } from '../../lib/time'

const DAY_START = 7 * 60
const DAY_END = 23 * 60
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START / 60 + i)

function pos(ts: string, date: string) {
  const p = sgParts(ts)
  const min = p.date < date ? DAY_START : p.date > date ? DAY_END : timeToMinutes(p.time)
  return ((Math.min(Math.max(min, DAY_START), DAY_END) - DAY_START) / (DAY_END - DAY_START)) * 100
}

/** Puts overlapping bookings on separate lanes so none hides another. */
function assignLanes<T extends { period: { start: string; end: string } }>(items: T[]) {
  const sorted = [...items].sort((a, b) => a.period.start.localeCompare(b.period.start))
  const laneEnds: string[] = []
  const placed = sorted.map((item) => {
    let lane = laneEnds.findIndex((end) => end <= item.period.start)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = item.period.end
    return { item, lane }
  })
  return { placed, laneCount: Math.max(1, laneEnds.length) }
}

export default function CalendarPage() {
  const [date, setDate] = useState(sgToday())
  const rooms = useRooms()
  const bookings = useBookingsOn(date)
  const list = bookings.data ?? []

  return (
    <div className="space-y-6">
      <PageHeader title="Bookings calendar" subtitle="Every room, day and night." />
      <div className="flex items-center gap-2">
        <button onClick={() => setDate(addDays(date, -1))} className="grid size-12 place-items-center rounded-xl bg-white ring-1 ring-slate-200" aria-label="Previous day">
          <Icon name="chevronLeft" />
        </button>
        <input type="date" className={cx(inputClass, 'flex-1')} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button onClick={() => setDate(addDays(date, 1))} className="grid size-12 place-items-center rounded-xl bg-white ring-1 ring-slate-200" aria-label="Next day">
          <Icon name="chevronRight" />
        </button>
        {/* always rendered so the arrows never move under the pointer */}
        <button
          onClick={() => setDate(sgToday())}
          disabled={date === sgToday()}
          className="min-h-12 rounded-xl px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:text-slate-300 disabled:hover:bg-transparent"
        >
          Today
        </button>
      </div>

      {rooms.isPending ? (
        <LoadingBlock />
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
          <div className="min-w-[640px]">
            <div className="relative mb-2 ml-32 h-5 text-[11px] text-slate-400">
              {HOURS.map((h) => (
                <span key={h} className="absolute -translate-x-1/2" style={{ left: `${((h * 60 - DAY_START) / (DAY_END - DAY_START)) * 100}%` }}>
                  {h % 12 === 0 ? 12 : h % 12}
                  {h < 12 ? 'a' : 'p'}
                </span>
              ))}
            </div>
            {rooms.data?.map((r) => {
              const { placed, laneCount } = assignLanes(list.filter((b) => b.roomId === r.id))
              return (
              <div key={r.id} className="flex items-center border-t border-slate-100 py-2">
                <div className="w-32 shrink-0 pr-2 text-sm font-semibold">{r.name}</div>
                <div className="relative flex-1 rounded-lg bg-slate-50" style={{ height: Math.max(48, laneCount * 40 + 8) }}>
                  {/* day / night shading */}
                  <div className="absolute inset-y-0 rounded-r-lg bg-violet-100/60" style={{ left: `${((18 * 60 - DAY_START) / (DAY_END - DAY_START)) * 100}%`, right: 0 }} />
                  {placed.map(({ item: b, lane }) => {
                      const left = pos(b.period.start, date)
                      const width = Math.max(1.5, pos(b.period.end, date) - left)
                      return (
                        <div
                          key={b.id}
                          title={`${b.orgName} · ${b.bookedByName} · ${formatRange(b.period)} · ${describeScope(b)}`}
                          className={cx(
                            'absolute overflow-hidden rounded-md px-1.5 text-[11px] leading-tight font-semibold text-white',
                            b.orgType === 'tuition_centre' ? 'bg-gradient-to-r from-orange-500 to-fuchsia-600' : b.scope === 'whole_room' ? 'bg-blue-600' : 'bg-sky-500',
                          )}
                          style={{ left: `${left}%`, width: `${width}%`, top: `calc(${(lane / laneCount) * 100}% + 4px)`, height: `calc(${100 / laneCount}% - 8px)` }}
                        >
                          <span className="block truncate pt-1">{b.orgName}</span>
                          <span className="block truncate font-normal opacity-90">{b.scope === 'whole_room' ? 'Whole room' : `${b.seatCount} seat${b.seatCount === 1 ? '' : 's'}`}</span>
                        </div>
                      )
                    })}
                </div>
              </div>
              )
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-blue-600" /> Company · whole room</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-sky-500" /> Company · seats</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-gradient-to-r from-orange-500 to-fuchsia-600" /> Tuition</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-violet-100" /> Night rates</span>
          </div>
        </div>
      )}

      <section>
        <h2 className="mb-2 text-lg font-bold">{formatDate(date)} · {list.length} booking{list.length === 1 ? '' : 's'}</h2>
        {bookings.isPending ? (
          <LoadingBlock />
        ) : list.length === 0 ? (
          <EmptyState icon="calendar" title="No bookings this day" />
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl bg-white px-4 shadow-sm ring-1 ring-slate-200/70">
            {list.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-semibold">
                    {formatRange(b.period)} · {b.room.name}
                  </p>
                  <p className="text-sm text-slate-500">
                    {b.orgName} · {b.bookedByName} · {describeScope(b)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {b.refundRequest?.status === 'pending' && <Badge tone="amber">Cancel requested</Badge>}
                  <Money cents={b.priceCents} className="font-semibold" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
