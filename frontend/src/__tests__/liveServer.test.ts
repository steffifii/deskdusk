// Compares the mock's answers with the real server's, for every demo account. Skipped unless a freshly started demo
// server is running:  cd backend; ./mvnw spring-boot:test-run   then   LIVE_SERVER=1 npx vitest run liveServer
import { describe, expect, it } from 'vitest'
import { server } from '../api/http'
import { DEMO_ACCOUNTS } from '../api/auth'
import * as mock from '../api/mock'
import type { Api } from '../api'
import type { Me } from '../types/api'
import { addDays, sgTimestamp, sgToday } from '../lib/time'

/** Ids and Stripe references are random on each side, times are written differently, and rooms are listed in another order. */
function plain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plain).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, /^(seq|createdAt|updatedAt|completedAt|decidedAt|sku|clientRequestId)$/.test(k) ? '*' : plain(v)]))
  if (typeof value !== 'string') return value
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(value) || /^(cs|pi|cus|evt)_/.test(value)) return 'id'
  return /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : value
}

function reads(api: Api, me: Me): Record<string, () => Promise<unknown>> {
  const list: Record<string, () => Promise<unknown>> = { me: async () => ({ ...me, activeContextKey: '*' }) }
  if (me.contexts.some((c) => c.orgId)) {
    list.wallet = api.wallets.getMyWallet
    list.transactions = api.wallets.listMyTransactions
    list.rooms = api.rooms.listRooms
    list.rates = api.rooms.listRoomRates
    list.seats = async () => api.rooms.listSeats((await api.rooms.listRooms()).sort((a, b) => a.name.localeCompare(b.name))[0].id)
    list.pantry = api.pantry.listPantryItems
  }
  for (const c of me.contexts) {
    const org = c.orgId!
    const add = (name: string, f: () => Promise<unknown>) => (list[`${name} at ${c.orgName}`] = f)
    if (c.orgId) add('topup targets', () => api.wallets.listTopupTargets(org))
    if (['employee', 'manager', 'teacher'].includes(c.roleCode)) {
      add('bookings', () => api.bookings.listMyBookings(org))
      add('quote', async () => {
        const [from, to] = c.orgType === 'company' ? ['09:00', '11:00'] : ['19:00', '20:30']
        const day = addDays(sgToday(), 20)
        return api.bookings.quoteBooking({ orgId: org, roomId: (await api.rooms.listRooms()).sort((a, b) => a.name.localeCompare(b.name))[0].id, start: sgTimestamp(day, from), end: sgTimestamp(day, to), scope: 'whole_room' })
      })
    }
    if (c.roleCode === 'manager') {
      add('team', () => api.manager.listTeam(org))
      add('spending', () => api.manager.getTeamSpending(org))
      add('team bookings', () => api.manager.listTeamBookings(org))
      add('company wallet', () => api.manager.getCompanyWallet(org))
    }
    if (c.roleCode === 'teacher') {
      add('classes', () => api.teacher.listMyClasses(org))
      add('sessions', () => api.teacher.listMySessions(org))
      add('income', () => api.teacher.listMyIncome(org))
      add('revenue share', () => api.teacher.getMyRevenueShare(org))
    }
    if (c.roleCode === 'student') add('timetable', () => api.student.getMyTimetable(org))
    if (c.roleCode === 'centre_admin') add('overview', () => api.centre.getCentreOverview(org))
    if (c.roleCode === 'platform_admin') {
      const a = api.admin
      Object.assign(list, {
        overview: a.getOverview, refunds: a.listRefundRequests, targets: a.listRuleTargets, agreements: a.listAgreements, revenue: a.listRevenueRows,
        calendar: () => a.listBookingsOn(sgToday()), topups: a.listTopups, roomsAdmin: a.listRoomsAdmin, pantryAdmin: a.listPantryAdmin,
      })
    }
  }
  return list
}

describe.skipIf(!process.env.LIVE_SERVER)('the server answers like the mock', () => {
  for (const account of DEMO_ACCOUNTS) {
    it(account.fullName, async () => {
      const fromMock = reads(mock, await mock.auth.loginAsDemo(account.email))
      const fromServer = reads(server, await server.auth.loginAsDemo(account.email))
      expect(Object.keys(fromServer)).toEqual(Object.keys(fromMock))
      // the server may send more fields, never fewer or different ones
      for (const name of Object.keys(fromMock)) expect.soft({ x: plain(await fromServer[name]()) }, name).toMatchObject({ x: plain(await fromMock[name]()) })
    })
  }
})
