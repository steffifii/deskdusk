// The same functions as the mock, answered by the Spring Boot server.
import type { Api } from '..'
import type {
  ClassForm,
  DemoAccount,
  Me,
  NewPerson,
  Organisation,
  OrganisationForm,
  PasswordLink,
  Person,
  StudentForm,
  StudentWithoutLogin,
  TopupStatusView,
} from '../../types/api'
import type { UUID } from '../../types'
import { ApiError } from '../error'
import { call, getToken, payOnce, setToken } from './client'

interface LoggedIn {
  token: string
  me: Me
}

function remember({ token, me }: LoggedIn): Me {
  setToken(token)
  return me
}

const get = <T>(path: string) => call<T>('GET', path)
const query = (params: Record<string, string>) => '?' + new URLSearchParams(params)

export const server: Api = {
  auth: {
    login: async (email, password) => remember(await call('POST', '/auth/login', { email: email.trim(), password })),
    loginAsDemo: async (email) => remember(await call('POST', '/demo/login', { email })),
    logout: async () => setToken(null),
    getMe: async () => {
      if (!getToken()) return null
      try {
        return await get<Me>('/me')
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null
        throw e
      }
    },
    setActiveContext: (key) => call('PUT', '/me/active-context', { key }),
    /** Without the server's demo profile this address doesn't exist, so there are no buttons. */
    listDemoAccounts: async () => {
      try {
        return await get<DemoAccount[]>('/demo/accounts')
      } catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) return []
        throw e
      }
    },
    resetDemoData: async () => {
      await call('POST', '/demo/reset')
      setToken(null)
    },
  },
  wallets: {
    getMyWallet: () => get('/wallets/me'),
    listMyTransactions: () => get('/wallets/me/transactions'),
    listTopupTargets: (orgId) => get(`/orgs/${orgId}/topup-targets`),
    createTopup: (input) => call('POST', '/topups', input),
    payTopup: () => Promise.reject(new ApiError('Card payments happen on the Stripe page.')),
  },
  rooms: {
    listRooms: () => get('/rooms'),
    listSeats: (roomId) => get(`/rooms/${roomId}/seats`),
    listRoomRates: () => get('/room-rates'),
    getRoomAvailability: (roomId, start, end) => get(`/rooms/${roomId}/availability${query({ start, end })}`),
  },
  bookings: {
    quoteBooking: (req) => call('POST', '/bookings/quote', req),
    createBooking: (req) => payOnce('/bookings', req),
    listMyBookings: (orgId) => get(`/bookings/mine${query({ orgId })}`),
    requestCancellation: (bookingId, reason) => call('POST', `/bookings/${bookingId}/refund-requests`, { reason }),
  },
  pantry: {
    listPantryItems: () => get('/pantry/items'),
    placePantryOrder: (req) => payOnce('/pantry/orders', req),
  },
  manager: {
    listTeam: (orgId) => get(`/orgs/${orgId}/team`),
    getTeamSpending: (orgId, month) => get(`/orgs/${orgId}/team/spending${month ? query({ month }) : ''}`),
    listTeamBookings: (orgId) => get(`/orgs/${orgId}/team/bookings`),
    getCompanyWallet: (orgId) => get(`/orgs/${orgId}/wallet`),
  },
  teacher: {
    listMyClasses: (orgId) => get(`/centres/${orgId}/my/classes`),
    listMySessions: (orgId) => get(`/centres/${orgId}/my/sessions`),
    bookClassSession: ({ orgId, ...req }) => payOnce(`/centres/${orgId}/my/sessions`, req),
    saveAttendance: (orgId, sessionId, entries) => call('PUT', `/centres/${orgId}/my/sessions/${sessionId}/attendance`, { entries }),
    reportIncome: ({ orgId, ...income }) => call('POST', `/centres/${orgId}/my/income`, income),
    listMyIncome: (orgId) => get(`/centres/${orgId}/my/income`),
    getMyRevenueShare: (orgId) => get(`/centres/${orgId}/my/revenue-share`),
  },
  student: { getMyTimetable: (orgId) => get(`/centres/${orgId}/my/timetable`) },
  centre: { getCentreOverview: (orgId) => get(`/centres/${orgId}/overview`) },
  admin: {
    getOverview: () => get('/admin/overview'),
    listRefundRequests: () => get('/admin/refund-requests'),
    decideRefund: (id, decision) => call('POST', `/admin/refund-requests/${id}/decision`, decision),
    listRuleTargets: () => get('/admin/agreement-targets'),
    listAgreements: () => get('/admin/agreements'),
    addAgreement: (input) => call('POST', '/admin/agreements', input),
    removeAgreement: (id) => call('DELETE', `/admin/agreements/${id}`),
    listRevenueRows: () => get('/admin/revenue'),
    createSettlements: async (month) => (await call<{ created: number }>('POST', '/admin/settlements', { month })).created,
    setSettlementStatus: (id, status) => call('PUT', `/admin/settlements/${id}/status`, { status }),
    listBookingsOn: (date) => get(`/admin/bookings${query({ date })}`),
    listTopups: () => get('/admin/topups'),
    listRoomsAdmin: () => get('/admin/rooms'),
    updateRoom: (id, patch) => call('PATCH', `/admin/rooms/${id}`, patch),
    addSeat: (roomId) => call('POST', `/admin/rooms/${roomId}/seats`),
    setSeatActive: (seatId, isActive) => call('PATCH', `/admin/seats/${seatId}`, { isActive }),
    updateRate: (rateId, patch) => call('PUT', `/admin/room-rates/${rateId}`, patch),
    createRoom: (input) => call('POST', '/admin/rooms', input),
    listPantryAdmin: () => get('/admin/pantry-items'),
    updatePantryItem: (id, patch) => call('PATCH', `/admin/pantry-items/${id}`, patch),
    createPantryItem: (input) => call('POST', '/admin/pantry-items', input),
  },
}

/** Setting up real users and places. The prototype has no use for these: its people are all in the demo data. */
export const setup = {
  getTopup: (id: UUID) => get<TopupStatusView>(`/topups/${id}`),
  /** Ends every other login of this person, and returns a new one for this device. */
  changePassword: async (currentPassword: string, newPassword: string) => remember(await call('POST', '/me/password', { currentPassword, newPassword })),
  setPassword: (token: string, newPassword: string) => call<void>('POST', '/auth/set-password', { token, newPassword }),
  voidIncome: (v: { orgId: UUID; incomeId: UUID }) => call('POST', `/centres/${v.orgId}/my/income/${v.incomeId}/void`),

  saveStudent: ({ orgId, id, ...form }: StudentForm & { orgId: UUID; id?: UUID }) =>
    id ? call('PATCH', `/centres/${orgId}/students/${id}`, form) : call('POST', `/centres/${orgId}/students`, form),
  /** The class first, then who is in it. */
  saveClass: async ({ orgId, id, studentIds, ...form }: ClassForm & { orgId: UUID; id?: UUID; studentIds?: UUID[] }) => {
    const path = `/centres/${orgId}/classes`
    const saved = await (id ? call<{ id: UUID }>('PATCH', `${path}/${id}`, form) : call<{ id: UUID }>('POST', path, form))
    if (studentIds) await call('PUT', `${path}/${saved.id}/students`, { studentIds })
  },

  listOrganisations: () => get<Organisation[]>('/admin/organisations'),
  saveOrganisation: ({ id, ...form }: OrganisationForm & { id?: UUID }) =>
    id ? call<Organisation>('PATCH', `/admin/organisations/${id}`, form) : call<Organisation>('POST', '/admin/organisations', form),
  listPeople: () => get<Person[]>('/admin/people'),
  listStudentsWithoutLogin: () => get<StudentWithoutLogin[]>('/admin/students-without-login'),
  addPerson: (form: NewPerson) => call<Person>('POST', '/admin/people', form),
  changePerson: ({ id, ...form }: { id: UUID; fullName: string; email: string; phone: string }) => call<Person>('PATCH', `/admin/people/${id}`, form),
  changeMembership: ({ id, ...form }: { id: UUID; isActive?: boolean; managerMembershipId?: UUID }) => call<Person>('PATCH', `/admin/memberships/${id}`, form),
  createPasswordLink: (userId: UUID) => call<PasswordLink>('POST', `/admin/users/${userId}/password-link`),
}
