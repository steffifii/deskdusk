// Revenue share rules (simulating the backend):
//  * The rule for a piece of income is picked by the date it was received.
//    Most specific wins: class > teacher > centre; within a level, the latest effectiveFrom wins.
//  * Changing a % (a new rule with an effective-from date) therefore only affects income
//    received on or after that date.
//  * Settlements snapshot shareBps and the amount; they are never recalculated.
import type { Class, DateString, RevenueShareAgreement, UUID } from '../../types'
import type { RevenueMonthRow } from '../../types/api'
import { addDays, sgParts, sgToday } from '../../lib/time'
import type { MockDb } from './db'

export function agreementLevel(a: RevenueShareAgreement): 'centre' | 'teacher' | 'class' {
  return a.classId ? 'class' : a.teacherUserId ? 'teacher' : 'centre'
}

export function resolveAgreement(d: MockDb, cls: Class, date: DateString): RevenueShareAgreement | null {
  const live = d.revenueShareAgreements.filter(
    (a) => a.orgId === cls.orgId && a.effectiveFrom <= date && (a.effectiveTo === null || a.effectiveTo >= date),
  )
  const latest = (list: RevenueShareAgreement[]) => [...list].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null
  return (
    latest(live.filter((a) => a.classId === cls.id)) ??
    latest(live.filter((a) => !a.classId && a.teacherUserId === cls.teacherUserId)) ??
    latest(live.filter((a) => !a.classId && !a.teacherUserId))
  )
}

/** Integer cents, rounded to the nearest cent. */
export function shareOf(amountCents: number, bps: number): number {
  return Math.round((amountCents * bps) / 10000)
}

export function monthOf(ts: string): string {
  return sgParts(ts).date.slice(0, 7)
}

export function monthBounds(month: string): { start: DateString; end: DateString } {
  const [y, m] = month.split('-').map(Number)
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  return { start: `${month}-01`, end: addDays(next, -1) }
}

interface Computed {
  gross: number
  share: number
  bps: number | null
  agreementId: UUID | null
}

/** Live calculation for one class + month from the income rows. */
export function computeMonth(d: MockDb, cls: Class, month: string): Computed {
  const rows = d.classIncome.filter((i) => i.classId === cls.id && monthOf(i.receivedAt) === month)
  let gross = 0
  let share = 0
  const bpsSeen = new Set<number>()
  let agreementId: UUID | null = null
  for (const row of rows) {
    const rule = resolveAgreement(d, cls, sgParts(row.receivedAt).date)
    const bps = rule?.shareBps ?? 0
    gross += row.amountCents
    share += shareOf(row.amountCents, bps)
    bpsSeen.add(bps)
    agreementId = rule?.id ?? agreementId
  }
  return { gross, share, bps: bpsSeen.size === 1 ? [...bpsSeen][0] : null, agreementId }
}

/** Monthly revenue share rows for the given classes: settled months use the snapshot. */
export function revenueRows(d: MockDb, classes: Class[]): RevenueMonthRow[] {
  const thisMonth = sgToday().slice(0, 7)
  const rows: RevenueMonthRow[] = []
  for (const cls of classes) {
    const months = new Set<string>()
    for (const i of d.classIncome) if (i.classId === cls.id) months.add(monthOf(i.receivedAt))
    for (const s of d.revenueShareSettlements) if (s.classId === cls.id) months.add(s.periodStart.slice(0, 7))
    const base = {
      classId: cls.id,
      className: cls.name,
      teacherName: d.users.find((u) => u.id === cls.teacherUserId)?.fullName ?? '',
      orgId: cls.orgId,
      orgName: d.organisations.find((o) => o.id === cls.orgId)?.name ?? '',
    }
    for (const month of months) {
      const settlement = d.revenueShareSettlements.find((s) => s.classId === cls.id && s.periodStart === `${month}-01`)
      if (settlement) {
        rows.push({
          ...base,
          month,
          grossIncomeCents: settlement.grossIncomeCents,
          shareBps: settlement.shareBps,
          shareAmountCents: settlement.shareAmountCents,
          status: settlement.status,
          settlementId: settlement.id,
        })
      } else {
        const c = computeMonth(d, cls, month)
        rows.push({
          ...base,
          month,
          grossIncomeCents: c.gross,
          shareBps: c.bps,
          shareAmountCents: c.share,
          status: month >= thisMonth ? 'open' : 'unsettled',
          settlementId: null,
        })
      }
    }
  }
  return rows.sort((a, b) => b.month.localeCompare(a.month) || a.className.localeCompare(b.className))
}
