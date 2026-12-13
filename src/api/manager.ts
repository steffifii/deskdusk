// Manager endpoints. Real backend: GET /orgs/:orgId/team, /orgs/:orgId/team/spending?month=,
// /orgs/:orgId/team/bookings, /orgs/:orgId/wallet
import type { UUID } from '../types'
import type { CompanyWalletView, OrgBookingView, SpendingLine, TeamMemberView, TeamSpendingSummary } from '../types/api'
import { sgToday } from '../lib/time'
import type { MockDb } from './mock/db'
import { monthOf } from './mock/revenue'
import { ApiError, endpoint, requireMembership, requireUser, userWallet } from './mock/util'
import { orgBookingView, transactionView } from './mock/views'

function teamOf(d: MockDb, orgId: UUID) {
  const user = requireUser(d)
  const me = requireMembership(d, user.id, orgId, ['manager'])
  const reports = d.orgMemberships.filter((m) => m.reportsToMembershipId === me.id && m.isActive)
  return { user, me, reports }
}

/**
 * Spending by one user in a month: their own wallet (bookings for this company + pantry), plus
 * bookings they made that were paid from the company wallet.
 */
function spendingFor(d: MockDb, userId: UUID, orgId: UUID, month: string): SpendingLine {
  const wallet = userWallet(d, userId)
  const companyWalletId = d.wallets.find((w) => w.orgId === orgId)?.id
  let bookingsCents = 0
  let pantryCents = 0
  let refundsCents = 0
  let companyWalletCents = 0
  for (const t of d.walletTransactions) {
    if (monthOf(t.createdAt) !== month) continue
    if (t.walletId !== wallet.id && t.walletId !== companyWalletId) continue
    const booking = t.referenceType === 'booking' ? d.bookings.find((b) => b.id === t.referenceId) : null
    const order = t.referenceType === 'pantry_order' ? d.pantryOrders.find((o) => o.id === t.referenceId) : null
    const fromCompany = t.walletId === companyWalletId
    // company wallet: only what this person spent
    if (fromCompany && (booking?.bookedByUserId ?? order?.userId) !== userId) continue
    let spent = 0
    if (t.txnType === 'room_booking' && booking?.orgId === orgId) bookingsCents += (spent = -t.amountCents)
    if (t.txnType === 'pantry_purchase') pantryCents += (spent = -t.amountCents)
    if (t.txnType === 'refund' && booking?.orgId === orgId) refundsCents += -(spent = -t.amountCents)
    if (fromCompany) companyWalletCents += spent
  }
  return {
    userId,
    fullName: d.users.find((u) => u.id === userId)?.fullName ?? '',
    bookingsCents,
    pantryCents,
    refundsCents,
    totalCents: bookingsCents + pantryCents - refundsCents,
    companyWalletCents,
  }
}

export function listTeam(orgId: UUID): Promise<TeamMemberView[]> {
  return endpoint((d) => {
    const { reports } = teamOf(d, orgId)
    const month = sgToday().slice(0, 7)
    return reports
      .map((m) => {
        const u = d.users.find((x) => x.id === m.userId)!
        const w = userWallet(d, u.id)
        return {
          membershipId: m.id,
          userId: u.id,
          fullName: u.fullName,
          email: u.email,
          roleName: d.roles.find((r) => r.id === m.roleId)?.name ?? '',
          walletId: w.id,
          balanceCents: w.balanceCents,
          monthSpendCents: spendingFor(d, u.id, orgId, month).totalCents,
        }
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
  })
}

export function getTeamSpending(orgId: UUID, month: string = sgToday().slice(0, 7)): Promise<TeamSpendingSummary> {
  return endpoint((d) => {
    const { user, reports } = teamOf(d, orgId)
    const lines = [user.id, ...reports.map((m) => m.userId)].map((id) => spendingFor(d, id, orgId, month))
    const sum = (k: keyof Omit<SpendingLine, 'userId' | 'fullName'>) => lines.reduce((n, l) => n + l[k], 0)
    return {
      month,
      bookingsCents: sum('bookingsCents'),
      pantryCents: sum('pantryCents'),
      refundsCents: sum('refundsCents'),
      totalCents: sum('totalCents'),
      companyWalletCents: sum('companyWalletCents'),
      byMember: lines.map((l) => (l.userId === user.id ? { ...l, fullName: `${l.fullName} (you)` } : l)),
    }
  })
}

/** Bookings made for this company by the manager and their team. */
export function listTeamBookings(orgId: UUID): Promise<OrgBookingView[]> {
  return endpoint((d) => {
    const { user, reports } = teamOf(d, orgId)
    const people = new Set([user.id, ...reports.map((m) => m.userId)])
    return d.bookings
      .filter((b) => b.orgId === orgId && people.has(b.bookedByUserId))
      .sort((a, b) => Date.parse(a.period.start) - Date.parse(b.period.start))
      .map((b) => orgBookingView(d, b))
  })
}

export function getCompanyWallet(orgId: UUID): Promise<CompanyWalletView> {
  return endpoint((d) => {
    const { user } = teamOf(d, orgId)
    const wallet = d.wallets.find((w) => w.orgId === orgId)
    if (!wallet) throw new ApiError('This company has no wallet yet.', 404, 'not_found')
    return {
      walletId: wallet.id,
      orgName: d.organisations.find((o) => o.id === orgId)?.name ?? '',
      balanceCents: wallet.balanceCents,
      transactions: d.walletTransactions
        .filter((t) => t.walletId === wallet.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map((t) => transactionView(d, t, user.id)),
    }
  })
}
