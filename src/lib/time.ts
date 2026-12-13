// All times are Singapore time (UTC+8, no DST).
import type { DateString, TimeString, Timestamp } from '../types'

export const TZ = 'Asia/Singapore'
const OFFSET = '+08:00'

/** "2026-12-12", "09:30" -> "2026-12-12T09:30:00+08:00" */
export function sgTimestamp(date: DateString, time: TimeString): Timestamp {
  return `${date}T${time}:00${OFFSET}`
}

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Wall-clock date and time in Singapore for any timestamp. */
export function sgParts(ts: Timestamp | Date): { date: DateString; time: TimeString } {
  const d = typeof ts === 'string' ? new Date(ts) : ts
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

export function sgToday(): DateString {
  return sgParts(new Date()).date
}

export function addDays(date: DateString, days: number): DateString {
  const d = new Date(`${date}T12:00:00${OFFSET}`)
  d.setUTCDate(d.getUTCDate() + days)
  return sgParts(d).date
}

/** 0 = Sunday ... 6 = Saturday (matches room_rates.day_of_week) */
export function dayOfWeek(date: DateString): number {
  return new Date(`${date}T12:00:00${OFFSET}`).getUTCDay()
}

export function timeToMinutes(t: TimeString): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function minutesToTime(min: number): TimeString {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

export function overlaps(a: { start: Timestamp; end: Timestamp }, b: { start: Timestamp; end: Timestamp }): boolean {
  return Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end)
}

const dateFmt = new Intl.DateTimeFormat('en-SG', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
const dateYearFmt = new Intl.DateTimeFormat('en-SG', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('en-SG', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true })
const dateTimeFmt = new Intl.DateTimeFormat('en-SG', {
  timeZone: TZ,
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

/** "Sat, 12 Dec", with the year added when it isn't this year ("Wed, 1 Jan 2025"). */
export function formatDate(ts: Timestamp | DateString): string {
  const d = new Date(ts.length === 10 ? `${ts}T12:00:00${OFFSET}` : ts)
  return (sgParts(d).date.slice(0, 4) === sgToday().slice(0, 4) ? dateFmt : dateYearFmt).format(d)
}

/** "9:30 am" */
export function formatTime(ts: Timestamp): string {
  return timeFmt.format(new Date(ts))
}

/** "12 Dec, 9:30 am" */
export function formatDateTime(ts: Timestamp): string {
  return dateTimeFmt.format(new Date(ts))
}

/** "9:30 am – 11:00 am" */
export function formatRange(r: { start: Timestamp; end: Timestamp }): string {
  return `${formatTime(r.start)} – ${formatTime(r.end)}`
}

/** "Today", "Tomorrow", or "Sat, 12 Dec" */
export function friendlyDate(ts: Timestamp | DateString): string {
  const date = ts.length === 10 ? ts : sgParts(ts).date
  const today = sgToday()
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  if (date === addDays(today, -1)) return 'Yesterday'
  return formatDate(date)
}

/** "9 am", "1:30 pm" for a HH:MM wall time */
export function formatWallTime(t: TimeString): string {
  const min = timeToMinutes(t)
  const h = Math.floor(min / 60)
  const m = min % 60
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`
}

export function formatHours(hours: number): string {
  return `${hours % 1 === 0 ? hours : hours.toFixed(1)} hr${hours === 1 ? '' : 's'}`
}

/** "2026-12" -> "Dec 2026" */
export function formatMonth(month: string): string {
  return new Intl.DateTimeFormat('en-SG', { month: 'short', year: 'numeric', timeZone: TZ }).format(new Date(`${month}-15T12:00:00${OFFSET}`))
}

/** "2026-12" -> "2026-11" */
export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
